import { HttpStatus, Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { lockPair } from '../matches/pair-lock.js';
import { PERSON_COLUMNS, type PersonRow } from '../users/person-card.js';
import type { ReportReason } from './report.entity.js';

export interface NewReport {
  reason: ReportReason;
  details: string | null;
  messageId: string | null;
}

@Injectable()
export class SafetyRepository {
  constructor(private readonly db: DataSource) {}

  async userExists(userId: string): Promise<boolean> {
    const rows = await this.db.query<unknown[]>(
      'SELECT 1 FROM users WHERE id = $1',
      [userId],
    );
    return rows.length > 0;
  }

  /**
   * Blocks, ends any active match, and stores the report if there is one, all in one
   * transaction. Takes the pair lock so a like-back can't create a match after the
   * block has been checked. Returns the id of the match it ended, if any.
   */
  async block(
    blockerId: string,
    blockedId: string,
    report?: NewReport,
  ): Promise<{ endedMatchId: string | null }> {
    return this.db.transaction(async (tx) => {
      const [userAId, userBId] = await lockPair(tx, blockerId, blockedId);
      if (report) await insertReport(tx, blockerId, blockedId, report);

      await tx.query(
        `INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [blockerId, blockedId],
      );
      const [ended] = await tx.query<[{ id: string }[], number]>(
        `UPDATE matches SET unmatched_at = now(), unmatched_by = $3
          WHERE user_a_id = $1 AND user_b_id = $2 AND unmatched_at IS NULL
          RETURNING id`,
        [userAId, userBId, blockerId],
      );
      return { endedMatchId: ended[0]?.id ?? null };
    });
  }

  // An ended match stays ended; unblocking only lets them appear in Discover again.
  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.db.query(
      'DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2',
      [blockerId, blockedId],
    );
  }

  async findBlocked(
    blockerId: string,
  ): Promise<(PersonRow & { blockedAt: Date })[]> {
    return this.db.query(
      `SELECT ${PERSON_COLUMNS}, b.created_at AS "blockedAt"
         FROM blocks b
         JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = $1
        ORDER BY b.created_at DESC`,
      [blockerId],
    );
  }
}

async function insertReport(
  tx: EntityManager,
  reporterId: string,
  reportedId: string,
  report: NewReport,
): Promise<void> {
  let messageText: string | null = null;
  if (report.messageId) {
    // Only a message the reported person sent in a chat with the reporter, including
    // one that has since been unmatched.
    const [message] = await tx.query<{ body: string }[]>(
      `SELECT msg.body FROM messages msg
         JOIN matches m ON m.id = msg.match_id
        WHERE msg.id = $1 AND msg.sender_id = $2
          AND m.user_a_id = LEAST($2::uuid, $3::uuid)
          AND m.user_b_id = GREATEST($2::uuid, $3::uuid)`,
      [report.messageId, reportedId, reporterId],
    );
    if (!message) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.VALIDATION_FAILED,
        "That message isn't one they sent you.",
        [
          {
            path: 'messageId',
            message: "That message isn't one they sent you.",
          },
        ],
      );
    }
    messageText = message.body;
  }
  await tx.query(
    `INSERT INTO reports
       (reporter_id, reported_id, reason, details, message_id, message_text)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      reporterId,
      reportedId,
      report.reason,
      report.details,
      report.messageId,
      messageText,
    ],
  );
}
