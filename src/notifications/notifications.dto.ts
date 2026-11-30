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

export type NotificationDto =
  LikeReceivedNotificationDto | NewMatchNotificationDto;

export interface NotificationsPageDto {
  notifications: NotificationDto[];
  unreadCount: number;
  nextCursor: string | null;
}
