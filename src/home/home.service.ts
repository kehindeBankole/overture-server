import { Injectable } from '@nestjs/common';
import type { ConversationDto, NewMatchDto } from '../chat/chat.dto.js';
import { ChatService } from '../chat/chat.service.js';
import type { DatingMode } from '../dating-settings/dating-settings.entity.js';
import { DatingSettingsService } from '../dating-settings/dating-settings.service.js';
import { DiscoverService } from '../discover/discover.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { FullProfile } from '../users/user.js';
import { UsersService } from '../users/users.service.js';

// Ordered by priority; the client shows the first one.
export type ProfileGap = 'prompts' | 'interests' | 'basics';

export interface HomeDto {
  displayName: string | null;
  mode: DatingMode | null;
  likesYouCount: number;
  /** Matches with no messages yet, newest first, up to 10. */
  newMatches: NewMatchDto[];
  unreadConversations: {
    /** Conversations with at least one unread message. */
    count: number;
    latest: ConversationDto[];
  };
  savedCount: number;
  unreadNotifications: number;
  /** Empty optional profile sections, most useful first. */
  profileGaps: ProfileGap[];
}

const NEW_MATCHES_SHOWN = 10;
const UNREAD_SHOWN = 3;

@Injectable()
export class HomeService {
  constructor(
    private readonly users: UsersService,
    private readonly datingSettings: DatingSettingsService,
    private readonly discover: DiscoverService,
    private readonly chat: ChatService,
    private readonly notifications: NotificationsService,
  ) {}

  async home(userId: string): Promise<HomeDto> {
    const [profile, settings, stats, inbox, unreadNotifications] =
      await Promise.all([
        this.users.getProfile(userId),
        this.datingSettings.getMine(userId),
        this.discover.homeStats(userId),
        this.chat.conversations(userId),
        this.notifications.unreadCount(userId),
      ]);
    const unread = inbox.conversations.filter((c) => c.unreadCount > 0);
    return {
      displayName: profile.displayName,
      mode: settings.mode,
      likesYouCount: stats.likesYouCount,
      newMatches: inbox.newMatches.slice(0, NEW_MATCHES_SHOWN),
      unreadConversations: {
        count: unread.length,
        latest: unread.slice(0, UNREAD_SHOWN),
      },
      savedCount: stats.savedCount,
      unreadNotifications,
      profileGaps: profileGaps(profile),
    };
  }
}

export function profileGaps(profile: FullProfile): ProfileGap[] {
  const gaps: ProfileGap[] = [];
  if (profile.prompts.length === 0) gaps.push('prompts');
  if (profile.interests.length === 0) gaps.push('interests');
  if (!profile.relationshipGoal || !profile.jobTitle || !profile.hometown) {
    gaps.push('basics');
  }
  return gaps;
}
