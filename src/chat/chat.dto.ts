import type { MatchSource } from '../matches/match.entity.js';
import type { PersonCardDto } from '../users/person-card.js';

import type { Reaction } from './message-reaction.entity.js';

export interface MessagePreviewDto {
  id: string;
  text: string;
  fromMe: boolean;
  sentAt: Date; // ISO 8601 in JSON
  // Only on the caller's own messages, so the client can reconcile optimistic sends.
  clientMessageId: string | null;
}

export interface MessageDto extends MessagePreviewDto {
  // First 100 characters of the quoted message; null if not a reply or the original is gone.
  replyTo: { messageId: string; fromMe: boolean; text: string } | null;
  // At most two: one per person.
  reactions: { reaction: Reaction; fromMe: boolean }[];
}

// A match with no messages yet.
export interface NewMatchDto {
  matchId: string;
  source: MatchSource;
  matchedAt: Date;
  person: PersonCardDto;
}

export interface ConversationDto {
  matchId: string;
  // agent_intro: the app opens the chat with "Your agents introduced you".
  source: MatchSource;
  person: PersonCardDto;
  lastMessage: MessagePreviewDto;
  unreadCount: number;
}

export interface ConversationsDto {
  newMatches: NewMatchDto[];
  conversations: ConversationDto[];
  totalUnread: number;
}

export interface MessagesPageDto {
  messages: MessageDto[];
  // Pass as ?before= for older messages; null at the start of the chat.
  nextCursor: string | null;
}
