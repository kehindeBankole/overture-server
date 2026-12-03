import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { lockPair } from '../matches/pair-lock.js';
import { PERSON_COLUMNS, type PersonRow } from '../users/person-card.js';
import type { AgentNotes, VerdictOutput } from './agent-brain.js';
import type {
  AgentStage,
  EndedReason,
  Side,
} from './agent-conversation.entity.js';

export interface ConversationRow extends PersonRow {
  conversationId: string;
  stage: AgentStage;
  proposedAt: Date;
  startedAt: Date | null;
  introAt: Date | null;
  matchId: string | null;
  messageCount: number;
  updatedAt: Date;
  side: Side;
  goAheadAt: Date | null;
  introRequestedAt: Date | null;
  endedAt: Date | null;
  endedReason: EndedReason | null;
  summary: string | null;
  whyItCouldWork: string[];
  stillChecking: string[];
  shared: string[];
  area: string | null;
}

export interface AgentMessageRow {
  id: string;
  side: Side;
  text: string;
  createdAt: Date;
}

export interface TurnContext {
  id: string;
  stage: 'talking' | 'judging';
  nextSpeaker: Side;
  messageCount: number;
  users: Record<Side, string>;
  transcript: { side: Side; text: string }[];
}

export interface NewSide {
  userId: string;
  summary: string | null;
  whyItCouldWork: string[];
}

export type ActionOutcome<T> = 'not_found' | 'ended' | T;

// Someone in Agent mode, with their agent switched on.
const AGENT_ACTIVE = (alias: string) => `
  EXISTS (SELECT 1 FROM dating_settings ds
           WHERE ds.user_id = ${alias}
             AND ds.mode = 'agent' AND NOT ds.agent_paused)`;

// Stages where the agents are still talking, so the conversation counts toward the cap.
const IN_PROGRESS: AgentStage[] = ['talking', 'judging'];

// A run that has been claimed this long is assumed dead and is picked up again.
const STALE_CLAIM = '10 minutes';

@Injectable()
export class AgentsRepository {
  constructor(private readonly db: DataSource) {}

  async setPaused(userId: string, paused: boolean): Promise<void> {
    await this.db.query(
      `UPDATE dating_settings SET agent_paused = $2 WHERE user_id = $1`,
      [userId, paused],
    );
  }

  async isPaused(userId: string): Promise<boolean> {
    const [row] = await this.db.query<{ paused: boolean }[]>(
      `SELECT agent_paused AS paused FROM dating_settings WHERE user_id = $1`,
      [userId],
    );
    return row?.paused ?? false;
  }

  // Conversations the person has committed to: talking, or waiting for the other
  // person after their own Go ahead.
  async countCommitted(
    userId: string,
    db: EntityManager = this.db.manager,
  ): Promise<number> {
    const [{ count }] = await db.query<{ count: number }[]>(
      `SELECT count(*)::int AS count
         FROM agent_conversation_sides me
         JOIN agent_conversations c ON c.id = me.conversation_id
        WHERE me.user_id = $1 AND me.ended_at IS NULL
          AND (c.stage = ANY($2)
               OR (c.stage = 'proposed' AND me.go_ahead_at IS NOT NULL))`,
      [userId, IN_PROGRESS],
    );
    return count;
  }

  // Hidden once either person blocked the other.
  async findForUser(
    userId: string,
    conversationId?: string,
  ): Promise<ConversationRow[]> {
    return this.db.query<ConversationRow[]>(
      `SELECT c.id AS "conversationId", c.stage, c.proposed_at AS "proposedAt",
              c.started_at AS "startedAt", c.intro_at AS "introAt",
              c.match_id AS "matchId", c.message_count AS "messageCount",
              c.updated_at AS "updatedAt",
              me.side, me.go_ahead_at AS "goAheadAt",
              me.intro_requested_at AS "introRequestedAt",
              me.ended_at AS "endedAt", me.ended_reason AS "endedReason",
              me.summary, me.why_it_could_work AS "whyItCouldWork",
              me.still_checking AS "stillChecking", me.shared,
              ${PERSON_COLUMNS}, u.area
         FROM agent_conversation_sides me
         JOIN agent_conversations c ON c.id = me.conversation_id
         JOIN agent_conversation_sides them
           ON them.conversation_id = c.id AND them.user_id <> me.user_id
         JOIN users u ON u.id = them.user_id
        WHERE me.user_id = $1
          AND ($2::uuid IS NULL OR c.id = $2)
          AND NOT EXISTS (SELECT 1 FROM blocks b
                           WHERE (b.blocker_id = $1 AND b.blocked_id = u.id)
                              OR (b.blocker_id = u.id AND b.blocked_id = $1))
        ORDER BY c.updated_at DESC
        LIMIT 200`,
      [userId, conversationId ?? null],
    );
  }

  async findMessages(conversationId: string): Promise<AgentMessageRow[]> {
    return this.db.query<AgentMessageRow[]>(
      `SELECT id, side, text, created_at AS "createdAt"
         FROM agent_messages WHERE conversation_id = $1
        ORDER BY created_at, id`,
      [conversationId],
    );
  }

  // People whose agent is on and who haven't had proposals in the last day.
  async findDueForProposals(limit: number): Promise<string[]> {
    const rows = await this.db.query<{ userId: string }[]>(
      `SELECT ds.user_id AS "userId" FROM dating_settings ds
         JOIN users u ON u.id = ds.user_id
        WHERE ds.mode = 'agent' AND NOT ds.agent_paused
          AND u.profile_status = 'complete'
          AND (ds.agent_proposed_at IS NULL
               OR ds.agent_proposed_at < now() - interval '1 day')
        ORDER BY ds.agent_proposed_at NULLS FIRST
        LIMIT $1`,
      [limit],
    );
    return rows.map((row) => row.userId);
  }

  // The candidate's own AI reasons about the person, for their side of a proposal.
  async findAiReasons(
    viewerId: string,
    candidateId: string,
  ): Promise<string[] | null> {
    const [row] = await this.db.query<{ reasons: string[] }[]>(
      `SELECT reasons FROM recommendations
        WHERE viewer_id = $1 AND candidate_id = $2`,
      [viewerId, candidateId],
    );
    return row?.reasons ?? null;
  }

  async markProposed(userId: string): Promise<void> {
    await this.db.query(
      `UPDATE dating_settings SET agent_proposed_at = now() WHERE user_id = $1`,
      [userId],
    );
  }

  async countProposedToday(userId: string): Promise<number> {
    const [{ count }] = await this.db.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM agent_conversations
        WHERE (user_a_id = $1 OR user_b_id = $1)
          AND proposed_at > now() - interval '1 day'`,
      [userId],
    );
    return count;
  }

  // Of the given candidates, those an agent may approach for this person, in the
  // given order: agent on, never paired before, not over their own daily limit, and
  // haven't recently passed on (or liked) the person themselves.
  async filterProposable(
    userId: string,
    candidateIds: string[],
    dailyLimit: number,
  ): Promise<string[]> {
    if (!candidateIds.length) return [];
    const rows = await this.db.query<{ id: string }[]>(
      `SELECT c.id FROM unnest($2::uuid[]) WITH ORDINALITY AS c(id, position)
        WHERE ${AGENT_ACTIVE('c.id')}
          AND NOT EXISTS (SELECT 1 FROM agent_conversations ac
                           WHERE ac.user_a_id = LEAST($1::uuid, c.id)
                             AND ac.user_b_id = GREATEST($1::uuid, c.id))
          AND NOT EXISTS (SELECT 1 FROM swipes w
                           WHERE w.swiper_id = c.id AND w.target_id = $1
                             AND (w.decision <> 'pass'
                                  OR w.decided_at > now() - interval '30 days'))
          AND (SELECT count(*) FROM agent_conversations ac
                WHERE (ac.user_a_id = c.id OR ac.user_b_id = c.id)
                  AND ac.proposed_at > now() - interval '1 day') < $3
        ORDER BY c.position`,
      [userId, candidateIds, dailyLimit],
    );
    return rows.map((row) => row.id);
  }

  // Returns null if the pair already has a conversation.
  async createProposal(
    first: NewSide & { shared: string[] },
    second: NewSide & { shared: string[] },
  ): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [a, b] =
        first.userId < second.userId ? [first, second] : [second, first];
      const [row] = await tx.query<{ id: string }[]>(
        `INSERT INTO agent_conversations (user_a_id, user_b_id, stage)
         VALUES ($1, $2, 'proposed')
         ON CONFLICT (user_a_id, user_b_id) DO NOTHING
         RETURNING id`,
        [a.userId, b.userId],
      );
      if (!row) return null;
      for (const [side, person] of [
        ['a', a],
        ['b', b],
      ] as const) {
        await tx.query(
          `INSERT INTO agent_conversation_sides
             (conversation_id, user_id, side, summary, why_it_could_work, shared)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            row.id,
            person.userId,
            side,
            person.summary,
            person.whyItCouldWork,
            person.shared,
          ],
        );
      }
      return row.id;
    });
  }

  // Locks the conversation row, so two actions on it (or an action and the worker)
  // run one after the other.
  private async lock(
    tx: EntityManager,
    userId: string,
    conversationId: string,
  ): Promise<{
    stage: AgentStage;
    me: SideState;
    them: SideState;
  } | null> {
    const [conversation] = await tx.query<{ stage: AgentStage }[]>(
      `SELECT stage FROM agent_conversations WHERE id = $1 FOR UPDATE`,
      [conversationId],
    );
    if (!conversation) return null;
    const sides = await tx.query<SideState[]>(
      `SELECT user_id AS "userId", side, go_ahead_at AS "goAheadAt",
              intro_requested_at AS "introRequestedAt", ended_at AS "endedAt"
         FROM agent_conversation_sides WHERE conversation_id = $1`,
      [conversationId],
    );
    const me = sides.find((s) => s.userId === userId);
    const them = sides.find((s) => s.userId !== userId);
    if (!me || !them) return null;
    const blocked = await tx.query<unknown[]>(
      `SELECT 1 FROM blocks
        WHERE (blocker_id = $1 AND blocked_id = $2)
           OR (blocker_id = $2 AND blocked_id = $1)`,
      [me.userId, them.userId],
    );
    if (blocked.length) return null;
    return { stage: conversation.stage, me, them };
  }

  async goAhead(
    userId: string,
    conversationId: string,
    cap: number,
  ): Promise<
    ActionOutcome<'limit' | { started: boolean; otherUserId: string }>
  > {
    return this.db.transaction(async (tx) => {
      // Serialises one person's Go aheads, so two at once can't both pass the cap.
      await tx.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [userId]);
      const state = await this.lock(tx, userId, conversationId);
      if (!state) return 'not_found';
      const { stage, me, them } = state;
      if (stage !== 'proposed' || me.endedAt) return 'ended';
      if (me.goAheadAt) {
        return { started: false, otherUserId: them.userId };
      }
      if ((await this.countCommitted(userId, tx)) >= cap) return 'limit';
      await tx.query(
        `UPDATE agent_conversation_sides SET go_ahead_at = now()
          WHERE conversation_id = $1 AND user_id = $2`,
        [conversationId, userId],
      );
      const started = Boolean(them.goAheadAt && !them.endedAt);
      await tx.query(
        `UPDATE agent_conversations
            SET stage = CASE WHEN $2 THEN 'talking' ELSE stage END,
                started_at = CASE WHEN $2 THEN now() ELSE started_at END,
                updated_at = now()
          WHERE id = $1`,
        [conversationId, started],
      );
      return { started, otherUserId: them.userId };
    });
  }

  // Ends one person's side. The other side carries on as if nothing happened (a
  // skipped proposal or a dismissed intro just expires for them), unless both sides
  // have now ended, which closes the conversation.
  async endMine(
    userId: string,
    conversationId: string,
    allowedStages: AgentStage[],
    reason: EndedReason,
  ): Promise<ActionOutcome<{ otherUserId: string }>> {
    return this.db.transaction(async (tx) => {
      const state = await this.lock(tx, userId, conversationId);
      if (!state) return 'not_found';
      const { stage, me, them } = state;
      if (!allowedStages.includes(stage) || me.endedAt) return 'ended';
      await endSide(tx, conversationId, userId, reason);
      if (them.endedAt) await close(tx, conversationId);
      else await touch(tx, conversationId);
      return { otherUserId: them.userId };
    });
  }

  // Stop and take over end the agents' talk for both people. The other person is
  // told only that it ended.
  async endBoth(
    userId: string,
    conversationId: string,
    reason: EndedReason,
  ): Promise<ActionOutcome<{ otherUserId: string }>> {
    return this.db.transaction(async (tx) => {
      const state = await this.lock(tx, userId, conversationId);
      if (!state) return 'not_found';
      const { stage, me, them } = state;
      if (!IN_PROGRESS.includes(stage) || me.endedAt) return 'ended';
      await endSide(tx, conversationId, userId, reason);
      await endSide(tx, conversationId, them.userId, 'closed');
      await close(tx, conversationId);
      return { otherUserId: them.userId };
    });
  }

  /**
   * Asks for an introduction. While the agents are still talking this ends their
   * talk and suggests the intro to the other person. Once both people have asked,
   * the match is created.
   */
  async requestIntro(
    userId: string,
    conversationId: string,
  ): Promise<
    ActionOutcome<
      | { matched: false; otherUserId: string; suggestedToThem: boolean }
      | { matched: true; otherUserId: string; matchId: string }
    >
  > {
    return this.db.transaction(async (tx) => {
      const state = await this.lock(tx, userId, conversationId);
      if (!state) return 'not_found';
      const { stage, me, them } = state;
      if (me.endedAt || !['talking', 'judging', 'intro'].includes(stage)) {
        return 'ended';
      }
      await tx.query(
        `UPDATE agent_conversation_sides
            SET intro_requested_at = COALESCE(intro_requested_at, now())
          WHERE conversation_id = $1 AND user_id = $2`,
        [conversationId, userId],
      );
      if (stage !== 'intro') {
        await tx.query(
          `UPDATE agent_conversations
              SET stage = 'intro', intro_at = now(), updated_at = now()
            WHERE id = $1`,
          [conversationId],
        );
        return {
          matched: false,
          otherUserId: them.userId,
          suggestedToThem: true,
        };
      }
      if (!them.introRequestedAt || them.endedAt) {
        await touch(tx, conversationId);
        return {
          matched: false,
          otherUserId: them.userId,
          suggestedToThem: false,
        };
      }
      const [userAId, userBId] = await lockPair(tx, userId, them.userId);
      // A match made earlier through Discover is kept as it is.
      const [match] = await tx.query<{ id: string }[]>(
        `INSERT INTO matches (user_a_id, user_b_id, source)
         VALUES ($1, $2, 'agent_intro')
         ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET source = matches.source
         RETURNING id`,
        [userAId, userBId],
      );
      await tx.query(
        `UPDATE agent_conversations
            SET stage = 'matched', match_id = $2, updated_at = now()
          WHERE id = $1`,
        [conversationId, match.id],
      );
      return { matched: true, otherUserId: them.userId, matchId: match.id };
    });
  }

  // Agents stop talking to anyone for this person. Suggested intros stay, since
  // the person can still act on them in any mode.
  async endAllFor(
    userId: string,
    reason: EndedReason,
  ): Promise<{ conversationId: string; otherUserId: string }[]> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<
        { conversationId: string; otherUserId: string }[]
      >(
        `SELECT c.id AS "conversationId",
                CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END
                  AS "otherUserId"
           FROM agent_conversations c
          WHERE (c.user_a_id = $1 OR c.user_b_id = $1)
            AND c.stage IN ('proposed', 'talking', 'judging')
          FOR UPDATE`,
        [userId],
      );
      for (const { conversationId, otherUserId } of rows) {
        await endSide(tx, conversationId, userId, reason);
        await endSide(tx, conversationId, otherUserId, 'closed');
        await close(tx, conversationId);
      }
      return rows;
    });
  }

  async endPair(blockerId: string, blockedId: string): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.query<{ id: string }[]>(
        `SELECT id FROM agent_conversations
          WHERE user_a_id = LEAST($1::uuid, $2::uuid)
            AND user_b_id = GREATEST($1::uuid, $2::uuid)
            AND stage <> 'closed'
          FOR UPDATE`,
        [blockerId, blockedId],
      );
      if (!row) return null;
      await endSide(tx, row.id, blockerId, 'blocked');
      await endSide(tx, row.id, blockedId, 'closed');
      await close(tx, row.id);
      return row.id;
    });
  }

  // Unanswered proposals and intros quietly expire for whoever is still waiting.
  async expire(
    proposalDays: number,
    introDays: number,
  ): Promise<{ conversationId: string; userIds: string[] }[]> {
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<{ id: string }[]>(
        `SELECT id FROM agent_conversations
          WHERE (stage = 'proposed'
                 AND proposed_at < now() - make_interval(days => $1))
             OR (stage = 'intro'
                 AND intro_at < now() - make_interval(days => $2))
          FOR UPDATE SKIP LOCKED`,
        [proposalDays, introDays],
      );
      const expired: { conversationId: string; userIds: string[] }[] = [];
      for (const { id } of rows) {
        const waiting = await tx.query<{ userId: string }[]>(
          `UPDATE agent_conversation_sides
              SET ended_at = now(), ended_reason = 'expired'
            WHERE conversation_id = $1 AND ended_at IS NULL
            RETURNING user_id AS "userId"`,
          [id],
        );
        await close(tx, id);
        expired.push({
          conversationId: id,
          userIds: waiting.map((row) => row.userId),
        });
      }
      return expired;
    });
  }

  // Conversations with a turn to run, where both people still have their agent on.
  async claimTurns(limit: number): Promise<string[]> {
    const [rows] = await this.db.query<[{ id: string }[], number]>(
      `UPDATE agent_conversations SET claimed_at = now()
        WHERE id IN (
              SELECT c.id FROM agent_conversations c
               WHERE c.stage IN ('talking', 'judging')
                 AND (c.claimed_at IS NULL
                      OR c.claimed_at < now() - $2::interval)
                 AND ${AGENT_ACTIVE('c.user_a_id')}
                 AND ${AGENT_ACTIVE('c.user_b_id')}
               ORDER BY c.updated_at
               LIMIT $1
               FOR UPDATE SKIP LOCKED)
        RETURNING id`,
      [limit, STALE_CLAIM],
    );
    return rows.map((row) => row.id);
  }

  async loadTurn(conversationId: string): Promise<TurnContext | null> {
    const [row] = await this.db.query<
      {
        stage: AgentStage;
        nextSpeaker: Side;
        messageCount: number;
        userAId: string;
        userBId: string;
      }[]
    >(
      `SELECT stage, next_speaker AS "nextSpeaker", message_count AS "messageCount",
              user_a_id AS "userAId", user_b_id AS "userBId"
         FROM agent_conversations WHERE id = $1`,
      [conversationId],
    );
    if (!row || (row.stage !== 'talking' && row.stage !== 'judging')) {
      return null;
    }
    const messages = await this.findMessages(conversationId);
    return {
      id: conversationId,
      stage: row.stage,
      nextSpeaker: row.nextSpeaker,
      messageCount: row.messageCount,
      users: { a: row.userAId, b: row.userBId },
      transcript: messages.map(({ side, text }) => ({ side, text })),
    };
  }

  // Applied only if nobody ended the conversation while the model was thinking.
  async saveTurn(
    conversationId: string,
    speaker: Side,
    speakerId: string,
    turn: { message: string; notes: AgentNotes; shared: string[] },
    lastMessage: boolean,
  ): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.query<{ stage: AgentStage }[]>(
        `SELECT stage FROM agent_conversations WHERE id = $1 FOR UPDATE`,
        [conversationId],
      );
      if (row?.stage !== 'talking') return false;
      await tx.query(
        `INSERT INTO agent_messages (conversation_id, side, text)
         VALUES ($1, $2, $3)`,
        [conversationId, speaker, turn.message],
      );
      await saveNotes(tx, conversationId, speakerId, turn.notes);
      // Everything the agent was ever allowed to share, even if settings changed since.
      await tx.query(
        `UPDATE agent_conversation_sides
            SET shared = ARRAY(SELECT DISTINCT unnest(shared || $3::varchar[]))
          WHERE conversation_id = $1 AND user_id = $2`,
        [conversationId, speakerId, turn.shared],
      );
      await tx.query(
        `UPDATE agent_conversations
            SET message_count = message_count + 1,
                next_speaker = $2,
                stage = CASE WHEN $3 THEN 'judging' ELSE stage END,
                claimed_at = NULL, failures = 0, last_error = NULL,
                updated_at = now()
          WHERE id = $1`,
        [conversationId, speaker === 'a' ? 'b' : 'a', lastMessage],
      );
      return true;
    });
  }

  // Both agents' verdicts at once: an intro needs both to say yes.
  async saveVerdicts(
    conversationId: string,
    verdicts: { userId: string; verdict: VerdictOutput }[],
  ): Promise<'intro' | 'no_fit' | null> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.query<{ stage: AgentStage }[]>(
        `SELECT stage FROM agent_conversations WHERE id = $1 FOR UPDATE`,
        [conversationId],
      );
      if (row?.stage !== 'judging') return null;
      for (const { userId, verdict } of verdicts) {
        await saveNotes(tx, conversationId, userId, verdict);
        await tx.query(
          `UPDATE agent_conversation_sides SET verdict = $3
            WHERE conversation_id = $1 AND user_id = $2`,
          [conversationId, userId, verdict.verdict],
        );
      }
      const outcome = verdicts.every((v) => v.verdict.verdict === 'intro')
        ? 'intro'
        : 'no_fit';
      if (outcome === 'intro') {
        await tx.query(
          `UPDATE agent_conversations
              SET stage = 'intro', intro_at = now(), claimed_at = NULL,
                  updated_at = now()
            WHERE id = $1`,
          [conversationId],
        );
      } else {
        for (const { userId } of verdicts) {
          await endSide(tx, conversationId, userId, 'no_fit');
        }
        await close(tx, conversationId);
      }
      return outcome;
    });
  }

  // Left claimed, so it is retried after STALE_CLAIM; after five failures in a row
  // it closes rather than retrying forever.
  async failTurn(conversationId: string, error: string): Promise<string[]> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.query<{ failures: number }[]>(
        `UPDATE agent_conversations
            SET failures = failures + 1, last_error = $2
          WHERE id = $1 RETURNING failures`,
        [conversationId, error.slice(0, 500)],
      );
      if (!row || row.failures < 5) return [];
      const ended = await tx.query<{ userId: string }[]>(
        `UPDATE agent_conversation_sides
            SET ended_at = now(), ended_reason = 'closed'
          WHERE conversation_id = $1 AND ended_at IS NULL
          RETURNING user_id AS "userId"`,
        [conversationId],
      );
      await close(tx, conversationId);
      return ended.map((r) => r.userId);
    });
  }
}

interface SideState {
  userId: string;
  side: Side;
  goAheadAt: Date | null;
  introRequestedAt: Date | null;
  endedAt: Date | null;
}

async function endSide(
  tx: EntityManager,
  conversationId: string,
  userId: string,
  reason: EndedReason,
): Promise<void> {
  await tx.query(
    `UPDATE agent_conversation_sides SET ended_at = now(), ended_reason = $3
      WHERE conversation_id = $1 AND user_id = $2 AND ended_at IS NULL`,
    [conversationId, userId, reason],
  );
}

async function close(tx: EntityManager, conversationId: string): Promise<void> {
  await tx.query(
    `UPDATE agent_conversations
        SET stage = 'closed', closed_at = now(), claimed_at = NULL, updated_at = now()
      WHERE id = $1`,
    [conversationId],
  );
}

async function touch(tx: EntityManager, conversationId: string): Promise<void> {
  await tx.query(
    `UPDATE agent_conversations SET updated_at = now() WHERE id = $1`,
    [conversationId],
  );
}

async function saveNotes(
  tx: EntityManager,
  conversationId: string,
  userId: string,
  notes: AgentNotes,
): Promise<void> {
  await tx.query(
    `UPDATE agent_conversation_sides
        SET summary = $3, why_it_could_work = $4, still_checking = $5
      WHERE conversation_id = $1 AND user_id = $2`,
    [
      conversationId,
      userId,
      notes.summary,
      notes.whyItCouldWork,
      notes.stillChecking,
    ],
  );
}
