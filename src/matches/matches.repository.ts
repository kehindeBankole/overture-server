import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PERSON_COLUMNS, type PersonRow } from '../users/person-card.js';
import type { MatchSource } from './match.entity.js';

export interface MatchRow extends PersonRow {
  matchId: string;
  source: MatchSource;
  matchedAt: Date;
}

@Injectable()
export class MatchesRepository {
  constructor(private readonly db: DataSource) {}

  // A pair is stored once with user_a < user_b, so the viewer can be either column and
  // the CASE picks the other person. matches_pair and matches_user_b cover both sides
  // of the OR.
  async findForUser(userId: string): Promise<MatchRow[]> {
    return this.db.query<MatchRow[]>(
      `SELECT m.id         AS "matchId",
              m.source,
              m.created_at AS "matchedAt",
              ${PERSON_COLUMNS}
         FROM matches m
         JOIN users u
           ON u.id = CASE WHEN m.user_a_id = $1 THEN m.user_b_id ELSE m.user_a_id END
        WHERE (m.user_a_id = $1 OR m.user_b_id = $1)
          AND m.unmatched_at IS NULL -- unmatched: gone for both
        ORDER BY m.created_at DESC`,
      [userId],
    );
  }

  // Hides the match for both people; purgeUnmatched() deletes it after 30 days.
  // Returns the other user's id, or null if it wasn't the caller's active match.
  async unmatch(userId: string, matchId: string): Promise<string | null> {
    const [rows] = await this.db.query<[{ otherUserId: string }[], number]>(
      `UPDATE matches SET unmatched_at = now(), unmatched_by = $1
        WHERE id = $2 AND (user_a_id = $1 OR user_b_id = $1)
          AND unmatched_at IS NULL
        RETURNING CASE WHEN user_a_id = $1 THEN user_b_id ELSE user_a_id END
                  AS "otherUserId"`,
      [userId, matchId],
    );
    return rows[0]?.otherUserId ?? null;
  }

  // Messages cascade.
  async purgeUnmatched(): Promise<number> {
    const result = await this.db.query<[unknown[], number]>(
      `DELETE FROM matches WHERE unmatched_at < now() - interval '30 days'`,
    );
    return result[1];
  }
}
