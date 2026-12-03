import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PhotoUrls } from '../photos/photo-urls.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { toPersonCard } from '../users/person-card.js';
import type {
  NotificationDto,
  NotificationsPageDto,
} from './notifications.dto.js';
import {
  NotificationsRepository,
  type NotificationRow,
} from './notifications.repository.js';

const KEEP_DAYS = 90;

// Notifications are stored so they are waiting when the app opens, and also pushed
// over the WebSocket when the user is online.
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notifications: NotificationsRepository,
    private readonly photoUrls: PhotoUrls,
    private readonly realtime: RealtimeGateway,
  ) {}

  async list(
    userId: string,
    { before, limit }: { before?: string; limit: number },
  ): Promise<NotificationsPageDto> {
    const [rows, unreadCount] = await Promise.all([
      this.notifications.findForUser(userId, before, limit + 1),
      this.notifications.countUnread(userId),
    ]);
    const page = rows.slice(0, limit);
    return {
      notifications: await Promise.all(page.map((row) => this.toDto(row))),
      unreadCount,
      nextCursor:
        rows.length > limit ? page[page.length - 1].notificationId : null,
    };
  }

  async markAllRead(userId: string): Promise<void> {
    await this.notifications.markAllRead(userId);
    this.realtime.sendTo(userId, {
      event: 'notifications.changed',
      data: { unreadCount: 0 },
    });
  }

  // For changes that hide notifications without the user touching them, e.g. a block.
  async refreshBadge(userId: string): Promise<void> {
    this.realtime.sendTo(userId, {
      event: 'notifications.changed',
      data: { unreadCount: await this.notifications.countUnread(userId) },
    });
  }

  unreadCount(userId: string): Promise<number> {
    return this.notifications.countUnread(userId);
  }

  async likeReceived(userId: string, actorId: string): Promise<void> {
    const id = await this.notifications.addLikeReceived(userId, actorId);
    if (id) await this.announce(userId, id);
  }

  // Only the person who liked first; the liker learns of the match from the like response.
  async newMatch(
    userId: string,
    actorId: string,
    matchId: string,
  ): Promise<void> {
    await this.announce(
      userId,
      await this.notifications.addNewMatch(userId, actorId, matchId),
    );
  }

  async agentProposed(
    userId: string,
    actorId: string,
    conversationId: string,
  ): Promise<void> {
    await this.announce(
      userId,
      await this.notifications.addAgent(
        userId,
        'agent_proposed',
        actorId,
        conversationId,
      ),
    );
  }

  async agentIntro(
    userId: string,
    actorId: string,
    conversationId: string,
  ): Promise<void> {
    await this.announce(
      userId,
      await this.notifications.addAgent(
        userId,
        'agent_intro',
        actorId,
        conversationId,
      ),
    );
  }

  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async purgeOld(): Promise<void> {
    const deleted = await this.notifications.purgeOlderThan(KEEP_DAYS);
    if (deleted)
      this.logger.log(
        `Purged ${deleted} notifications over ${KEEP_DAYS} days old`,
      );
  }

  private async announce(
    userId: string,
    notificationId: string,
  ): Promise<void> {
    if (!this.realtime.isOnline(userId)) return; // stored either way; nothing to push
    const [row] = await this.notifications.findForUser(
      userId,
      undefined,
      1,
      notificationId,
    );
    if (!row) return;
    this.realtime.sendTo(userId, {
      event: 'notification.new',
      data: {
        notification: await this.toDto(row),
        unreadCount: await this.notifications.countUnread(userId),
      },
    });
  }

  private async toDto(row: NotificationRow): Promise<NotificationDto> {
    const base = {
      id: row.notificationId,
      createdAt: row.createdAt,
      read: row.readAt !== null,
    };
    if (row.type === 'like_received') return { ...base, type: 'like_received' };
    const person = toPersonCard(
      row,
      new Date(),
      await this.photoUrls.urlFor(row.photoKey),
    );
    if (row.type === 'agent_proposed' || row.type === 'agent_intro') {
      return {
        ...base,
        type: row.type,
        conversationId: row.conversationId!,
        person,
      };
    }
    return {
      ...base,
      type: 'new_match',
      matchId: row.matchId!,
      person,
    };
  }
}
