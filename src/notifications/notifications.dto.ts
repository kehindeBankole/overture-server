import type { PersonCardDto } from '../users/person-card.js';

// Deliberately omits who liked you.
export interface LikeReceivedNotificationDto {
  id: string;
  type: 'like_received';
  createdAt: Date;
  read: boolean;
}

export interface NewMatchNotificationDto {
  id: string;
  type: 'new_match';
  createdAt: Date;
  read: boolean;
  matchId: string;
  person: PersonCardDto;
}

// agent_proposed: "Your agent found someone to get to know: {name}."
// agent_intro: "Your agent suggests an intro with {name}."
export interface AgentNotificationDto {
  id: string;
  type: 'agent_proposed' | 'agent_intro';
  createdAt: Date;
  read: boolean;
  conversationId: string;
  person: PersonCardDto;
}

export type NotificationDto =
  LikeReceivedNotificationDto | NewMatchNotificationDto | AgentNotificationDto;

export interface NotificationsPageDto {
  notifications: NotificationDto[];
  unreadCount: number;
  nextCursor: string | null;
}
