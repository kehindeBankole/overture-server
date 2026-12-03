import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PERSON_COLUMNS, type PersonRow } from '../users/person-card.js';
import type { MatchSource } from '../matches/match.entity.js';
import type { Reaction } from './message-reaction.entity.js';

export interface ActiveMatch {
  id: string;
  otherUserId: string;
  // Picks the read column: each pair is stored once, with user_a < user_b.
  iAmUserA: boolean;
}

export interface ConversationRow extends PersonRow {
  matchId: string;
  matchedAt: Date;
  source: MatchSource;
  lastId: string | null;
  lastBody: string | null;
  lastSenderId: string | null;
  lastAt: Date | null;
  unreadCount: number;
}

export interface MessageRow {
  id: string;
  senderId: string;
  clientMessageId: string;
  body: string;
  createdAt: Date;
  // Null when not a reply or when the original was deleted.
  replyId: string | null;
  replySenderId: string | null;
  replyText: string | null;
  reactions: { userId: string; reaction: Reaction }[];
}

// A message with a short quote of what it replies to and its reactions, in one row.
// The reactions subquery is served by the (message_id, user_id) primary key.
const FULL_MESSAGE = `
  SELECT m.id, m.sender_id AS "senderId", m.client_message_id AS "clientMessageId",
         m.body, m.created_at AS "createdAt",
         r.id AS "replyId", r.sender_id AS "replySenderId",
         left(r.body, 100) AS "replyText",
         COALESCE((SELECT json_agg(json_build_object('userId', x.user_id,
                                                     'reaction', x.reaction)
                                   ORDER BY x.created_at)
                     FROM message_reactions x WHERE x.message_id = m.id),
                  '[]') AS reactions
    FROM messages m
    LEFT JOIN messages r ON r.id = m.reply_to_message_id`;

// Resolve "the other user" and "my read time" from the sorted pair, for user $1.
const OTHER_USER = `CASE WHEN m.user_a_id = $1 THEN m.user_b_id ELSE m.user_a_id END`;
const MY_READ_AT = `CASE WHEN m.user_a_id = $1 THEN m.user_a_read_at ELSE m.user_b_read_at END`;

@Injectable()
export class ChatRepository {
  constructor(private readonly db: DataSource) {}

  // Every chat action authorizes through this.
  async findActiveMatch(
    userId: string,
    matchId: string,
  ): Promise<ActiveMatch | null> {
    const [row] = await this.db.query<ActiveMatch[]>(
      `SELECT m.id, ${OTHER_USER} AS "otherUserId", m.user_a_id = $1 AS "iAmUserA"
         FROM matches m
        WHERE m.id = $2 AND (m.user_a_id = $1 OR m.user_b_id = $1)
          AND m.unmatched_at IS NULL`,
      [userId, matchId],
    );
    return row ?? null;
  }

  // LATERAL fetches the newest message once per match via the (match_id, created_at)
  // index. Unread means the other person's messages after my read time.
  async findConversations(userId: string): Promise<ConversationRow[]> {
    return this.db.query<ConversationRow[]>(
      `SELECT m.id AS "matchId", m.created_at AS "matchedAt", m.source, ${PERSON_COLUMNS},
              lm.id AS "lastId", lm.body AS "lastBody",
              lm.sender_id AS "lastSenderId", lm.created_at AS "lastAt",
              (SELECT count(*)::int FROM messages x
                WHERE x.match_id = m.id AND x.sender_id <> $1
                  AND x.created_at > COALESCE(${MY_READ_AT}, '-infinity')
              ) AS "unreadCount"
         FROM matches m
         JOIN users u ON u.id = ${OTHER_USER}
         LEFT JOIN LATERAL (
           SELECT id, body, sender_id, created_at FROM messages
            WHERE match_id = m.id ORDER BY created_at DESC, id DESC LIMIT 1
         ) lm ON true
        WHERE (m.user_a_id = $1 OR m.user_b_id = $1) AND m.unmatched_at IS NULL
        ORDER BY COALESCE(lm.created_at, m.created_at) DESC`,
      [userId],
    );
  }

  // The cursor is a message id. Comparing (created_at, id) as a pair keeps paging
  // stable when two messages share a timestamp.
  async findMessages(
    matchId: string,
    before: string | undefined,
    limit: number,
  ): Promise<MessageRow[]> {
    return this.db.query<MessageRow[]>(
      `${FULL_MESSAGE}
        WHERE m.match_id = $1
          AND ($2::uuid IS NULL OR (m.created_at, m.id) <
               (SELECT created_at, id FROM messages WHERE id = $2 AND match_id = $1))
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT $3`,
      [matchId, before ?? null, limit],
    );
  }

  async findMessage(
    matchId: string,
    messageId: string,
  ): Promise<MessageRow | null> {
    const [row] = await this.db.query<MessageRow[]>(
      `${FULL_MESSAGE} WHERE m.id = $1 AND m.match_id = $2`,
      [messageId, matchId],
    );
    return row ?? null;
  }

  // Returns the existing message on a retry. The unique index is what decides, so two
  // concurrent retries still store one message.
  async insertMessage(
    matchId: string,
    senderId: string,
    clientMessageId: string,
    body: string,
    replyToMessageId: string | null,
  ): Promise<{ message: MessageRow; matchId: string; created: boolean }> {
    const [inserted] = await this.db.query<{ id: string }[]>(
      `INSERT INTO messages (match_id, sender_id, client_message_id, body,
                             reply_to_message_id)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (sender_id, client_message_id) DO NOTHING
       RETURNING id`,
      [matchId, senderId, clientMessageId, body, replyToMessageId],
    );
    const [existing] = await this.db.query<{ id: string; matchId: string }[]>(
      `SELECT id, match_id AS "matchId" FROM messages
        WHERE sender_id = $1 AND client_message_id = $2`,
      [senderId, clientMessageId],
    );
    const [message] = await this.db.query<MessageRow[]>(
      `${FULL_MESSAGE} WHERE m.id = $1`,
      [existing.id],
    );
    return { message, matchId: existing.matchId, created: Boolean(inserted) };
  }

  // Sending the same reaction again removes it; a different one replaces it.
  async toggleReaction(
    messageId: string,
    userId: string,
    reaction: Reaction,
  ): Promise<void> {
    const removed = await this.db.query<[unknown[], number]>(
      `DELETE FROM message_reactions
        WHERE message_id = $1 AND user_id = $2 AND reaction = $3`,
      [messageId, userId, reaction],
    );
    if (removed[1] > 0) return;
    await this.db.query(
      `INSERT INTO message_reactions (message_id, user_id, reaction)
       VALUES ($1, $2, $3)
       ON CONFLICT (message_id, user_id)
       DO UPDATE SET reaction = EXCLUDED.reaction, created_at = now()`,
      [messageId, userId, reaction],
    );
  }

  async removeReaction(messageId: string, userId: string): Promise<void> {
    await this.db.query(
      `DELETE FROM message_reactions WHERE message_id = $1 AND user_id = $2`,
      [messageId, userId],
    );
  }

  async markRead(match: ActiveMatch): Promise<void> {
    const column = match.iAmUserA ? 'user_a_read_at' : 'user_b_read_at';
    await this.db.query(`UPDATE matches SET ${column} = now() WHERE id = $1`, [
      match.id,
    ]);
  }

  async countUnread(userId: string): Promise<number> {
    const [{ count }] = await this.db.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM messages x
         JOIN matches m ON m.id = x.match_id
        WHERE (m.user_a_id = $1 OR m.user_b_id = $1) AND m.unmatched_at IS NULL
          AND x.sender_id <> $1
          AND x.created_at > COALESCE(${MY_READ_AT}, '-infinity')`,
      [userId],
    );
    return count;
  }
}
