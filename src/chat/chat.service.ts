import {
  HttpStatus,
  Injectable,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { PhotoUrls } from '../photos/photo-urls.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { toPersonCard } from '../users/person-card.js';
import type {
  ConversationsDto,
  MessageDto,
  MessagePreviewDto,
  MessagesPageDto,
} from './chat.dto.js';
import {
  ChatRepository,
  type ActiveMatch,
  type MessageRow,
} from './chat.repository.js';
import {
  typingSchema,
  type HistoryQuery,
  type SendMessage,
} from './chat.schemas.js';
import type { Reaction } from './message-reaction.entity.js';

// A typing indicator with no update for this long is switched off.
const TYPING_TIMEOUT_MS = 5_000;

// Only the two people in an active match may chat. An unmatched chat and someone
// else's chat both return the same 404.
@Injectable()
export class ChatService implements OnModuleInit, OnModuleDestroy {
  // `${matchId}:${userId}` -> timer that switches the indicator off. In memory only.
  private readonly typing = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly chat: ChatRepository,
    private readonly photoUrls: PhotoUrls,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.realtime.onClientEvent('typing', (userId, data) =>
      this.typingEvent(userId, data),
    );
  }

  onModuleDestroy(): void {
    for (const timer of this.typing.values()) clearTimeout(timer);
  }

  async conversations(userId: string): Promise<ConversationsDto> {
    const rows = await this.chat.findConversations(userId);
    const today = new Date();
    const result: ConversationsDto = {
      newMatches: [],
      conversations: [],
      totalUnread: 0,
    };
    for (const row of rows) {
      const person = toPersonCard(
        row,
        today,
        await this.photoUrls.urlFor(row.photoKey),
      );
      if (!row.lastId) {
        result.newMatches.push({
          matchId: row.matchId,
          source: row.source,
          matchedAt: row.matchedAt,
          person,
        });
        continue;
      }
      result.conversations.push({
        matchId: row.matchId,
        source: row.source,
        person,
        lastMessage: toPreview(userId, {
          id: row.lastId,
          senderId: row.lastSenderId!,
          body: row.lastBody!,
          createdAt: row.lastAt!,
          clientMessageId: '', // not selected for the preview
        }),
        unreadCount: row.unreadCount,
      });
      result.totalUnread += row.unreadCount;
    }
    return result;
  }

  async history(
    userId: string,
    matchId: string,
    { before, limit }: HistoryQuery,
  ): Promise<MessagesPageDto> {
    await this.activeMatch(userId, matchId);
    // Fetch one extra row to know whether there are older messages.
    const rows = await this.chat.findMessages(matchId, before, limit + 1);
    const page = rows.slice(0, limit);
    return {
      messages: page.map((row) => toMessage(userId, row)),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  // Safe to retry with the same clientMessageId: the stored message is returned and
  // nothing is inserted twice.
  async send(
    userId: string,
    matchId: string,
    { clientMessageId, text, replyToMessageId }: SendMessage,
  ): Promise<{ message: MessageDto; recipientId: string; created: boolean }> {
    const match = await this.activeMatch(userId, matchId);
    if (
      replyToMessageId &&
      !(await this.chat.findMessage(matchId, replyToMessageId))
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.VALIDATION_FAILED,
        "The message you're replying to isn't in this chat.",
        [
          {
            path: 'replyToMessageId',
            message: "This message isn't in this chat.",
          },
        ],
      );
    }
    const saved = await this.chat.insertMessage(
      matchId,
      userId,
      clientMessageId,
      text,
      replyToMessageId ?? null,
    );
    this.stopTyping(matchId, userId, match.otherUserId);
    if (saved.matchId !== matchId) {
      // Same clientMessageId reused in a different chat: a client bug.
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.CONFLICT,
        'This message id was already used in another chat.',
      );
    }
    if (saved.created)
      await this.announce(matchId, userId, match.otherUserId, saved.message);
    return {
      message: toMessage(userId, saved.message),
      recipientId: match.otherUserId,
      created: saved.created,
    };
  }

  // Sets, replaces or (if the same reaction is sent again) removes the caller's
  // reaction, then pushes the new state to both people.
  async react(
    userId: string,
    matchId: string,
    messageId: string,
    reaction: Reaction | null,
  ): Promise<{ messageId: string; reactions: MessageDto['reactions'] }> {
    const match = await this.activeMatch(userId, matchId);
    if (!(await this.chat.findMessage(matchId, messageId))) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ErrorCode.NOT_FOUND,
        'This message is no longer available.',
      );
    }
    if (reaction) await this.chat.toggleReaction(messageId, userId, reaction);
    else await this.chat.removeReaction(messageId, userId);
    const row = (await this.chat.findMessage(matchId, messageId))!;
    for (const id of [match.otherUserId, userId]) {
      this.realtime.sendTo(id, {
        event: 'message.reaction',
        data: { matchId, messageId, reactions: toMessage(id, row).reactions },
      });
    }
    return { messageId, reactions: toMessage(userId, row).reactions };
  }

  /**
   * Relays typing state to the other person without storing it. If the client goes
   * quiet (backgrounded, lost signal) the server switches the indicator off after
   * TYPING_TIMEOUT_MS so it never gets stuck. Invalid input is ignored: typing is a
   * hint, not worth an error.
   */
  private async typingEvent(userId: string, data: unknown): Promise<void> {
    const parsed = typingSchema.safeParse(data);
    if (!parsed.success) return;
    const { matchId, isTyping } = parsed.data;
    const match = await this.chat.findActiveMatch(userId, matchId);
    if (!match) return;
    if (!isTyping) return this.stopTyping(matchId, userId, match.otherUserId);

    const key = `${matchId}:${userId}`;
    const wasTyping = this.typing.has(key);
    clearTimeout(this.typing.get(key));
    this.typing.set(
      key,
      setTimeout(
        () => this.stopTyping(matchId, userId, match.otherUserId),
        TYPING_TIMEOUT_MS,
      ),
    );
    if (!wasTyping) {
      this.realtime.sendTo(match.otherUserId, {
        event: 'typing',
        data: { matchId, isTyping: true },
      });
    }
  }

  private stopTyping(
    matchId: string,
    userId: string,
    otherUserId: string,
  ): void {
    const key = `${matchId}:${userId}`;
    if (!this.typing.has(key)) return;
    clearTimeout(this.typing.get(key));
    this.typing.delete(key);
    this.realtime.sendTo(otherUserId, {
      event: 'typing',
      data: { matchId, isTyping: false },
    });
  }

  // Only drives unread counts; read receipts are not exposed to the other person.
  async markRead(userId: string, matchId: string): Promise<void> {
    await this.chat.markRead(await this.activeMatch(userId, matchId));
    // Lets the user's other devices update their badge.
    this.realtime.sendTo(userId, {
      event: 'unread.changed',
      data: { totalUnread: await this.chat.countUnread(userId) },
    });
  }

  /**
   * Called only for newly created messages; a retry was already announced. The sender
   * also gets the event so their other devices update; the sending device matches it
   * to its optimistic message by clientMessageId. Offline clients catch up from history.
   */
  private async announce(
    matchId: string,
    senderId: string,
    recipientId: string,
    row: MessageRow,
  ): Promise<void> {
    this.realtime.sendTo(recipientId, {
      event: 'message.new',
      data: { matchId, message: toMessage(recipientId, row) },
    });
    this.realtime.sendTo(recipientId, {
      event: 'unread.changed',
      data: { totalUnread: await this.chat.countUnread(recipientId) },
    });
    this.realtime.sendTo(senderId, {
      event: 'message.new',
      data: { matchId, message: toMessage(senderId, row) },
    });
  }

  totalUnread(userId: string): Promise<number> {
    return this.chat.countUnread(userId);
  }

  private async activeMatch(
    userId: string,
    matchId: string,
  ): Promise<ActiveMatch> {
    const match = await this.chat.findActiveMatch(userId, matchId);
    if (!match) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ErrorCode.NOT_FOUND,
        'This chat is no longer available.',
      );
    }
    return match;
  }
}

function toPreview(
  userId: string,
  row: Pick<
    MessageRow,
    'id' | 'senderId' | 'body' | 'createdAt' | 'clientMessageId'
  >,
): MessagePreviewDto {
  const fromMe = row.senderId === userId;
  return {
    id: row.id,
    text: row.body,
    fromMe,
    sentAt: row.createdAt,
    clientMessageId: fromMe && row.clientMessageId ? row.clientMessageId : null,
  };
}

// fromMe is relative to `userId`, so the same row serializes differently per viewer.
function toMessage(userId: string, row: MessageRow): MessageDto {
  return {
    ...toPreview(userId, row),
    replyTo: row.replyId
      ? {
          messageId: row.replyId,
          fromMe: row.replySenderId === userId,
          text: row.replyText!,
        }
      : null,
    reactions: row.reactions.map((r) => ({
      reaction: r.reaction,
      fromMe: r.userId === userId,
    })),
  };
}
