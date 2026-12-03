import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { DatingMode } from '../dating-settings/dating-settings.entity.js';
import { lockPair } from '../matches/pair-lock.js';
import {
  PERSON_COLUMNS,
  PERSON_DETAIL_COLUMNS,
  type PersonProfileRow,
  type PersonRow,
} from '../users/person-card.js';
import type { Gender } from '../users/user.js';
import type { ReasonFacts } from './reasons.js';
import type { Decision } from './swipe.entity.js';

export interface Viewer {
  id: string;
  gender: Gender;
  interestedIn: Gender[];
  country: string;
  mode: DatingMode | null;
  facts: ReasonFacts;
}

export type FeedRow = PersonProfileRow & {
  aiRank: number | null;
  aiReasons: string[] | null;
};

// A passed person comes back into the feed after this long.
const PASS_COOLDOWN = '30 days';

// Whether the viewer may be shown this person at all. Shared by the feed and by
// like/pass, so the API can't be used to act on someone the feed would never show.
// Params: $1 viewer id, $2 gender, $3 interestedIn, $4 country.
const ELIGIBLE = `
      u.id <> $1                      -- never yourself
  AND u.profile_status = 'complete'   -- finished setup:
  AND s.mode IS NOT NULL              --   profile complete AND mode chosen
  AND u.gender = ANY($3)              -- they are who I'm interested in
  AND $2 = ANY(u.interested_in)       -- and I am who they're interested in
  AND u.country = $4                  -- same country
  AND EXISTS (SELECT 1 FROM photos p WHERE p.user_id = u.id)  -- has a photo
  AND NOT EXISTS (SELECT 1 FROM matches um      -- never someone you unmatched
                   WHERE um.user_a_id = LEAST($1::uuid, u.id)
                     AND um.user_b_id = GREATEST($1::uuid, u.id)
                     AND um.unmatched_at IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM blocks b        -- no block, in either direction
                   WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                      OR (b.blocker_id = u.id AND b.blocked_id = $1))
`;

// Plain SQL rather than the query builder so each filter reads like the rule it
// enforces. Values always go in as $n parameters, never interpolated.
@Injectable()
export class DiscoverRepository {
  constructor(private readonly db: DataSource) {}

  // With useRanking, people the AI ranked come first in its order and the rest follow
  // newest first. Without it (Manual mode, and the AI's own input) newest first only.
  async findCandidates(
    viewer: Viewer,
    limit: number,
    useRanking: boolean,
  ): Promise<FeedRow[]> {
    return this.db.query<FeedRow[]>(
      `SELECT ${PERSON_COLUMNS}, ${PERSON_DETAIL_COLUMNS},
              r.rank AS "aiRank", r.reasons AS "aiReasons"
         FROM users u
         JOIN dating_settings s ON s.user_id = u.id
         LEFT JOIN recommendations r
                ON $7 AND r.viewer_id = $1 AND r.candidate_id = u.id
        WHERE ${ELIGIBLE}
          AND NOT EXISTS (                -- not decided yet: a like is final, a save
                SELECT 1 FROM swipes w    -- lives in Saved, a pass expires after 30 days
                 WHERE w.swiper_id = $1 AND w.target_id = u.id
                   AND (w.decision IN ('like', 'save')
                        OR w.decided_at > now() - $6::interval))
          AND NOT EXISTS (                -- not already matched
                SELECT 1 FROM matches m
                 WHERE m.user_a_id = LEAST($1::uuid, u.id)
                   AND m.user_b_id = GREATEST($1::uuid, u.id))
        ORDER BY r.rank NULLS LAST, u.created_at DESC
        LIMIT $5`,
      [...eligibleParams(viewer), limit, PASS_COOLDOWN, useRanking],
    );
  }

  // Visible if the feed could show them (which covers Saved) or if they are a current
  // match, even one who has since moved country. LEFT JOIN so the match branch doesn't
  // depend on dating settings.
  async findPerson(
    viewer: Viewer,
    targetId: string,
  ): Promise<PersonProfileRow | null> {
    const [row] = await this.db.query<PersonProfileRow[]>(
      `SELECT ${PERSON_COLUMNS}, ${PERSON_DETAIL_COLUMNS}
         FROM users u
         LEFT JOIN dating_settings s ON s.user_id = u.id
        WHERE u.id = $5
          AND ((${ELIGIBLE}
               ) -- own line: ELIGIBLE ends in a -- comment
               OR EXISTS (SELECT 1 FROM matches m
                           WHERE m.user_a_id = LEAST($1::uuid, u.id)
                             AND m.user_b_id = GREATEST($1::uuid, u.id)
                             AND m.unmatched_at IS NULL))`,
      [...eligibleParams(viewer), targetId],
    );
    return row ?? null;
  }

  async isEligible(viewer: Viewer, targetId: string): Promise<boolean> {
    const rows = await this.db.query<unknown[]>(
      `SELECT 1 FROM users u
         JOIN dating_settings s ON s.user_id = u.id
        WHERE u.id = $5 AND ${ELIGIBLE}`,
      [...eligibleParams(viewer), targetId],
    );
    return rows.length > 0;
  }

  // Same ELIGIBLE rules as the feed, so someone who moved country or removed their
  // photo silently drops out of Saved.
  async findSaved(viewer: Viewer): Promise<(PersonRow & { savedAt: Date })[]> {
    return this.db.query(
      `SELECT ${PERSON_COLUMNS}, w.decided_at AS "savedAt"
         FROM swipes w
         JOIN users u ON u.id = w.target_id
         JOIN dating_settings s ON s.user_id = u.id
        WHERE w.swiper_id = $1 AND w.decision = 'save'
          AND ${ELIGIBLE}
        ORDER BY w.decided_at DESC`,
      eligibleParams(viewer),
    );
  }

  // Pending likes, newest first. ELIGIBLE drops people who became unavailable and
  // pairs that unmatched.
  async findLikesSent(
    viewer: Viewer,
    before: string | undefined,
    limit: number,
  ): Promise<{ rows: (PersonRow & { likedAt: Date })[]; total: number }> {
    const pending = `
         FROM swipes w
         JOIN users u ON u.id = w.target_id
         JOIN dating_settings s ON s.user_id = u.id
        WHERE w.swiper_id = $1 AND w.decision = 'like'
          AND ${ELIGIBLE}
          AND NOT EXISTS (SELECT 1 FROM matches m
                           WHERE m.user_a_id = LEAST($1::uuid, u.id)
                             AND m.user_b_id = GREATEST($1::uuid, u.id))
`;
    const [rows, [{ total }]] = await Promise.all([
      // The cursor is the last target id on the previous page. Comparing the
      // (decided_at, target_id) pair keeps the order stable when timestamps tie.
      this.db.query<(PersonRow & { likedAt: Date })[]>(
        `SELECT ${PERSON_COLUMNS}, w.decided_at AS "likedAt" ${pending}
           AND ($5::uuid IS NULL OR (w.decided_at, w.target_id) <
                (SELECT decided_at, target_id FROM swipes
                  WHERE swiper_id = $1 AND target_id = $5))
         ORDER BY w.decided_at DESC, w.target_id DESC
         LIMIT $6`,
        [...eligibleParams(viewer), before ?? null, limit],
      ),
      this.db.query<{ total: number }[]>(
        `SELECT count(*)::int AS total ${pending}`,
        eligibleParams(viewer),
      ),
    ]);
    return { rows, total };
  }

  /**
   * Turns a pending like into a pass. Takes the same pair lock as like(), so an unlike
   * and the other person's like-back can't interleave. Returns 'matched' if their like
   * already created a match, 'not_liked' if there was no like to take back.
   */
  async unlike(
    swiperId: string,
    targetId: string,
  ): Promise<'unliked' | 'matched' | 'not_liked'> {
    return this.db.transaction(async (tx) => {
      const [userAId, userBId] = await lockPair(tx, swiperId, targetId);
      const matched = await tx.query<unknown[]>(
        `SELECT 1 FROM matches WHERE user_a_id = $1 AND user_b_id = $2`,
        [userAId, userBId],
      );
      if (matched.length) return 'matched';
      const result = await tx.query<[unknown[], number]>(
        `UPDATE swipes SET decision = 'pass', decided_at = now()
          WHERE swiper_id = $1 AND target_id = $2 AND decision = 'like'`,
        [swiperId, targetId],
      );
      return result[1] > 0 ? 'unliked' : 'not_liked';
    });
  }

  /**
   * Returns false when the viewer already has `limit` people saved. Counts with the
   * same rules as findSaved so the limit matches the list the client shows. The
   * viewer's user row is locked so two concurrent saves can't both pass the check.
   */
  async save(
    viewer: Viewer,
    targetId: string,
    limit: number,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [
        viewer.id,
      ]);
      const [{ count }] = await tx.query<{ count: string }[]>(
        `SELECT count(*) FROM swipes w
           JOIN users u ON u.id = w.target_id
           JOIN dating_settings s ON s.user_id = u.id
          WHERE w.swiper_id = $1 AND w.decision = 'save' AND w.target_id <> $5
            AND ${ELIGIBLE}`,
        [...eligibleParams(viewer), targetId],
      );
      if (Number(count) >= limit) return false;
      await saveDecision(tx, viewer.id, targetId, 'save');
      return true;
    });
  }

  // Deleting the decision puts them back in the feed.
  async unsave(swiperId: string, targetId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM swipes WHERE swiper_id = $1 AND target_id = $2 AND decision = 'save'`,
      [swiperId, targetId],
    );
  }

  // Passes still inside the cooldown, for people who are still eligible: the number a
  // pass reset would bring back.
  async countPassed(viewer: Viewer): Promise<number> {
    const [{ count }] = await this.db.query<{ count: string }[]>(
      `SELECT count(*) FROM swipes w
         JOIN users u ON u.id = w.target_id
         JOIN dating_settings s ON s.user_id = u.id
        WHERE w.swiper_id = $1 AND w.decision = 'pass'
          AND w.decided_at > now() - $5::interval
          AND ${ELIGIBLE}
`,
      [...eligibleParams(viewer), PASS_COOLDOWN],
    );
    return Number(count);
  }

  // People who liked the viewer and are still in the viewer's feed: eligible, not yet
  // decided on (or passed outside the cooldown), and not matched. Only a count is
  // exposed so the likes aren't revealed outside Discover.
  async countLikesYou(viewer: Viewer): Promise<number> {
    const [{ count }] = await this.db.query<{ count: string }[]>(
      `SELECT count(*) FROM swipes theirs
         JOIN users u ON u.id = theirs.swiper_id
         JOIN dating_settings s ON s.user_id = u.id
        WHERE theirs.target_id = $1 AND theirs.decision = 'like'
          AND ${ELIGIBLE}
          AND NOT EXISTS (SELECT 1 FROM swipes mine
                           WHERE mine.swiper_id = $1 AND mine.target_id = u.id
                             AND (mine.decision IN ('like', 'save')
                                  OR mine.decided_at > now() - $5::interval))
          AND NOT EXISTS (SELECT 1 FROM matches m
                           WHERE m.user_a_id = LEAST($1::uuid, u.id)
                             AND m.user_b_id = GREATEST($1::uuid, u.id))
`,
      [...eligibleParams(viewer), PASS_COOLDOWN],
    );
    return Number(count);
  }

  async resetPasses(swiperId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM swipes WHERE swiper_id = $1 AND decision = 'pass'`,
      [swiperId],
    );
  }

  async pass(swiperId: string, targetId: string): Promise<void> {
    await saveDecision(this.db.manager, swiperId, targetId, 'pass');
  }

  /**
   * Records a like and creates the match if it is mutual. Returns the match id (null if
   * not mutual), or blocked: true if either person blocked the other.
   *
   * Without the lock, two people liking each other at the same moment would each check
   * for the other's uncommitted like, both see nothing, and no match would be made. The
   * advisory lock is per pair and released at commit, so the second request waits and
   * then sees the first like. The unique index on matches is a second safeguard.
   */
  async like(
    swiperId: string,
    targetId: string,
  ): Promise<{ blocked: true } | { blocked: false; matchId: string | null }> {
    return this.db.transaction(async (tx) => {
      const [userAId, userBId] = await lockPair(tx, swiperId, targetId);
      // The caller's eligibility check ran before the lock, so a block may have
      // landed since. Checked again here, where a block can't interleave.
      const blocked = await tx.query<unknown[]>(
        `SELECT 1 FROM blocks
          WHERE (blocker_id = $1 AND blocked_id = $2)
             OR (blocker_id = $2 AND blocked_id = $1)`,
        [swiperId, targetId],
      );
      if (blocked.length) return { blocked: true };
      await saveDecision(tx, swiperId, targetId, 'like');

      const likedBack = await tx.query<unknown[]>(
        `SELECT 1 FROM swipes
          WHERE swiper_id = $1 AND target_id = $2 AND decision = 'like'`,
        [targetId, swiperId],
      );
      if (likedBack.length === 0) return { blocked: false, matchId: null };

      // Liking again after a match returns the existing match.
      const [match] = await tx.query<{ id: string }[]>(
        `INSERT INTO matches (user_a_id, user_b_id, source)
         VALUES ($1, $2, 'discover')
         ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET source = matches.source
         RETURNING id`,
        [userAId, userBId],
      );
      return { blocked: false, matchId: match.id };
    });
  }
}

function eligibleParams(viewer: Viewer): unknown[] {
  return [viewer.id, viewer.gender, viewer.interestedIn, viewer.country];
}

// Deciding again about the same person replaces the previous decision.
async function saveDecision(
  db: EntityManager,
  swiperId: string,
  targetId: string,
  decision: Decision,
): Promise<void> {
  await db.query(
    `INSERT INTO swipes (swiper_id, target_id, decision, decided_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (swiper_id, target_id)
     DO UPDATE SET decision = EXCLUDED.decision, decided_at = EXCLUDED.decided_at`,
    [swiperId, targetId, decision],
  );
}
