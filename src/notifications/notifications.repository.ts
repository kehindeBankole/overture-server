import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { PERSON_COLUMNS, type PersonRow } from '../users/person-card.js';
import type { NotificationType } from './notification.entity.js';

export interface NotificationRow extends PersonRow {
  notificationId: string;
  type: NotificationType;
  matchId: string | null;
  conversationId: string | null;
  readAt: Date | null;
  createdAt: Date;
}

// Must match Discover's pass cooldown.
const PASS_COOLDOWN = '30 days';

// Applied on every read so the list never shows something that is no longer true.
// A like still counts while the actor likes $1 and $1 hasn't liked, saved, recently
// passed or matched them (same rule as Home's likesYouCount). A match counts until
// it is unmatched. A block hides the like; it also unmatches, which hides the match.
const STILL_TRUE = `(
  (n.type = 'like_received'
    AND EXISTS (SELECT 1 FROM swipes theirs
                 WHERE theirs.swiper_id = n.actor_id AND theirs.target_id = $1
                   AND theirs.decision = 'like')
    AND NOT EXISTS (SELECT 1 FROM swipes mine
                     WHERE mine.swiper_id = $1 AND mine.target_id = n.actor_id
                       AND (mine.decision IN ('like', 'save')
                            OR mine.decided_at > now() - interval '${PASS_COOLDOWN}'))
    AND NOT EXISTS (SELECT 1 FROM matches m
                     WHERE m.user_a_id = LEAST($1::uuid, n.actor_id)
                       AND m.user_b_id = GREATEST($1::uuid, n.actor_id))
    AND NOT EXISTS (SELECT 1 FROM blocks b
                     WHERE (b.blocker_id = $1 AND b.blocked_id = n.actor_id)
                        OR (b.blocker_id = n.actor_id AND b.blocked_id = $1)))
  OR
  (n.type = 'new_match'
    AND EXISTS (SELECT 1 FROM matches m
                 WHERE m.id = n.match_id AND m.unmatched_at IS NULL))
  OR
  -- Agent notifications show while there is still something to act on.
  (n.type = 'agent_proposed'
    AND EXISTS (SELECT 1 FROM agent_conversations c
                  JOIN agent_conversation_sides me
                    ON me.conversation_id = c.id AND me.user_id = $1
                 WHERE c.id = n.agent_conversation_id AND c.stage = 'proposed'
                   AND me.ended_at IS NULL AND me.go_ahead_at IS NULL))
  OR
  (n.type = 'agent_intro'
    AND EXISTS (SELECT 1 FROM agent_conversations c
                  JOIN agent_conversation_sides me
                    ON me.conversation_id = c.id AND me.user_id = $1
                 WHERE c.id = n.agent_conversation_id AND c.stage = 'intro'
                   AND me.ended_at IS NULL AND me.intro_requested_at IS NULL))
)`;

@Injectable()
export class NotificationsRepository {
  constructor(private readonly db: DataSource) {}

  // Liking again later doesn't add a second row (partial unique index).
  async addLikeReceived(
    userId: string,
    actorId: string,
  ): Promise<string | null> {
    const [row] = await this.db.query<{ id: string }[]>(
      `INSERT INTO notifications (user_id, type, actor_id)
       VALUES ($1, 'like_received', $2)
       ON CONFLICT (user_id, actor_id) WHERE type = 'like_received'
       DO UPDATE SET created_at = now(), read_at = NULL
       RETURNING id`,
      [userId, actorId],
    );
    return row?.id ?? null;
  }

  async addNewMatch(
    userId: string,
    actorId: string,
    matchId: string,
  ): Promise<string> {
    const [row] = await this.db.query<{ id: string }[]>(
      `INSERT INTO notifications (user_id, type, actor_id, match_id)
       VALUES ($1, 'new_match', $2, $3) RETURNING id`,
      [userId, actorId, matchId],
    );
    return row.id;
  }

  async addAgent(
    userId: string,
    type: 'agent_proposed' | 'agent_intro',
    actorId: string,
    conversationId: string,
  ): Promise<string> {
    const [row] = await this.db.query<{ id: string }[]>(
      `INSERT INTO notifications (user_id, type, actor_id, agent_conversation_id)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [userId, type, actorId, conversationId],
    );
    return row.id;
  }

  // Cursor is the id of the last notification on the previous page.
  async findForUser(
    userId: string,
    before: string | undefined,
    limit: number,
    onlyId?: string,
  ): Promise<NotificationRow[]> {
    return this.db.query<NotificationRow[]>(
      `SELECT n.id AS "notificationId", n.type, n.match_id AS "matchId",
              n.agent_conversation_id AS "conversationId",
              n.read_at AS "readAt", n.created_at AS "createdAt", ${PERSON_COLUMNS}
         FROM notifications n
         JOIN users u ON u.id = n.actor_id
        WHERE n.user_id = $1 AND ${STILL_TRUE}
          AND ($2::uuid IS NULL OR (n.created_at, n.id) <
               (SELECT created_at, id FROM notifications WHERE id = $2 AND user_id = $1))
          AND ($4::uuid IS NULL OR n.id = $4)
        ORDER BY n.created_at DESC, n.id DESC
        LIMIT $3`,
      [userId, before ?? null, limit, onlyId ?? null],
    );
  }

  async countUnread(userId: string): Promise<number> {
    const [{ count }] = await this.db.query<{ count: number }[]>(
      `SELECT count(*)::int AS count FROM notifications n
        WHERE n.user_id = $1 AND n.read_at IS NULL AND ${STILL_TRUE}`,
      [userId],
    );
    return count;
  }

  async markAllRead(userId: string): Promise<void> {
    await this.db.query(
      `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`,
      [userId],
    );
  }

  async purgeOlderThan(days: number): Promise<number> {
    const result = await this.db.query<[unknown[], number]>(
      `DELETE FROM notifications WHERE created_at < now() - make_interval(days => $1)`,
      [days],
    );
    return result[1];
  }
}
