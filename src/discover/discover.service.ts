import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { DatingSettingsService } from '../dating-settings/dating-settings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PhotoUrls } from '../photos/photo-urls.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { RecommendationQueue } from '../recommendations/recommendation-queue.js';
import { PhotosRepository } from '../photos/photos.repository.js';
import { onboardingStep } from '../users/onboarding-step.js';
import {
  toPersonCard,
  toPersonProfile,
  type PersonProfileDto,
  type PersonProfileRow,
} from '../users/person-card.js';
import { UsersRepository } from '../users/users.repository.js';
import type {
  DiscoverFeedDto,
  LikeResultDto,
  LikesSentDto,
  SavedListDto,
} from './discover.dto.js';
import { DiscoverRepository, type Viewer } from './discover.repository.js';
import { reasonsFor } from './reasons.js';

export const FEED_SIZE = 10;
export const MAX_SAVED = 50;

@Injectable()
export class DiscoverService {
  constructor(
    private readonly users: UsersRepository,
    private readonly datingSettings: DatingSettingsService,
    private readonly discover: DiscoverRepository,
    private readonly photos: PhotosRepository,
    private readonly photoUrls: PhotoUrls,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
    private readonly recommendations: RecommendationQueue,
  ) {}

  // Decided people drop out of the candidates, so each call returns the next batch.
  async feed(userId: string): Promise<DiscoverFeedDto> {
    const viewer = await this.viewer(userId);
    return this.feedFor(viewer);
  }

  // Clears the viewer's passes and returns the refreshed first page in the same call,
  // so the client doesn't need a second request.
  async resetPasses(userId: string): Promise<DiscoverFeedDto> {
    const viewer = await this.viewer(userId);
    await this.discover.resetPasses(userId);
    return this.feedFor(viewer);
  }

  private async feedFor(viewer: Viewer): Promise<DiscoverFeedDto> {
    const useRanking = usesAi(viewer);
    const [rows, passedCount] = await Promise.all([
      this.discover.findCandidates(viewer, FEED_SIZE, useRanking),
      this.discover.countPassed(viewer),
    ]);
    // Unranked people only show once the ranked ones run out, or when someone new
    // joined since the last run: either way it's time for another.
    if (useRanking && rows.some((row) => row.aiRank === null)) {
      await this.recommendations.request(viewer.id);
    }
    return {
      cards: await Promise.all(
        rows.map((row) => this.toProfile(viewer, row, row.aiReasons)),
      ),
      passedCount,
    };
  }

  // Same 404 whatever the reason the person isn't visible.
  async person(userId: string, targetId: string): Promise<PersonProfileDto> {
    const viewer = await this.viewer(userId);
    const row = await this.discover.findPerson(viewer, targetId);
    if (!row) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ErrorCode.NOT_FOUND,
        'This person is no longer available.',
      );
    }
    return this.toProfile(viewer, row);
  }

  private async toProfile(
    viewer: Viewer,
    row: PersonProfileRow,
    aiReasons: string[] | null = null,
  ): Promise<PersonProfileDto> {
    const photoUrls = await Promise.all(
      row.photoKeys.map((key) => this.photoUrls.urlFor(key)),
    );
    return toPersonProfile(
      row,
      new Date(),
      photoUrls,
      aiReasons ?? reasonsFor(viewer.facts, row, viewer.mode),
    );
  }

  async like(userId: string, targetId: string): Promise<LikeResultDto> {
    await this.assertCanDecide(userId, targetId);
    const result = await this.discover.like(userId, targetId);
    if (result.blocked) throw unavailable();
    const { matchId } = result;
    if (!matchId) {
      await this.notifications.likeReceived(targetId, userId);
      return { matched: false };
    }
    // The liker learns about the match from the response; the other person gets a
    // notification and a realtime event.
    await this.notifications.newMatch(targetId, userId, matchId);
    this.realtime.sendTo(targetId, {
      event: 'match.new',
      data: { matchId, source: 'discover' },
    });
    return { matched: true, matchId };
  }

  async homeStats(
    userId: string,
  ): Promise<{ likesYouCount: number; savedCount: number }> {
    const viewer = await this.viewer(userId);
    const [likesYouCount, saved] = await Promise.all([
      this.discover.countLikesYou(viewer),
      this.discover.findSaved(viewer),
    ]);
    return { likesYouCount, savedCount: saved.length };
  }

  async likesSent(
    userId: string,
    { before, limit }: { before?: string; limit: number },
  ): Promise<LikesSentDto> {
    const viewer = await this.viewer(userId);
    // Fetch one extra row to know whether there is another page.
    const { rows, total } = await this.discover.findLikesSent(
      viewer,
      before,
      limit + 1,
    );
    const page = rows.slice(0, limit);
    const today = new Date();
    return {
      total,
      likes: await Promise.all(
        page.map(async (row) => ({
          likedAt: row.likedAt,
          person: toPersonCard(
            row,
            today,
            await this.photoUrls.urlFor(row.photoKey),
          ),
        })),
      ),
      nextCursor: rows.length > limit ? page[page.length - 1].id : null,
    };
  }

  // A match can't be unliked; the client has to unmatch instead.
  async unlike(userId: string, targetId: string): Promise<void> {
    await this.viewer(userId); // enforces the onboarding check
    const outcome = await this.discover.unlike(userId, targetId);
    if (outcome === 'matched') {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.ALREADY_MATCHED,
        "You've already matched. Unmatch from their chat instead.",
      );
    }
    // 'not_liked' is not an error: unlike is idempotent so retries and undo from a
    // second device succeed.
  }

  async save(userId: string, targetId: string): Promise<void> {
    const viewer = await this.assertCanDecide(userId, targetId);
    if (!(await this.discover.save(viewer, targetId, MAX_SAVED))) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.SAVED_LIMIT_REACHED,
        `You can keep up to ${MAX_SAVED} people for later. Like or pass on someone in Saved first.`,
      );
    }
  }

  // No eligibility check: removing someone from Saved is always allowed.
  async unsave(userId: string, targetId: string): Promise<void> {
    await this.discover.unsave(userId, targetId);
  }

  async saved(userId: string): Promise<SavedListDto> {
    const rows = await this.discover.findSaved(await this.viewer(userId));
    const today = new Date();
    return {
      limit: MAX_SAVED,
      saved: await Promise.all(
        rows.map(async (row) => ({
          savedAt: row.savedAt,
          person: toPersonCard(
            row,
            today,
            await this.photoUrls.urlFor(row.photoKey),
          ),
        })),
      ),
    };
  }

  async pass(userId: string, targetId: string): Promise<void> {
    await this.assertCanDecide(userId, targetId);
    await this.discover.pass(userId, targetId);
  }

  // One 404 for every ineligible target (yourself, another country, a deleted
  // account) so the API can't be used to probe who exists.
  private async assertCanDecide(
    userId: string,
    targetId: string,
  ): Promise<Viewer> {
    const viewer = await this.viewer(userId);
    if (!(await this.discover.isEligible(viewer, targetId))) {
      throw unavailable();
    }
    return viewer;
  }

  // Discover requires finished onboarding: until then there is nothing to filter on,
  // and the user would be invisible to everyone else anyway.
  async viewer(userId: string): Promise<Viewer> {
    const profile = await this.users.findProfile(userId);
    const settings = await this.datingSettings.getMine(userId);
    const photoCount = await this.photos.countForUser(userId);
    if (
      !profile ||
      onboardingStep(profile, settings, photoCount) !== 'done' ||
      !profile.gender ||
      !profile.country
    ) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.ONBOARDING_INCOMPLETE,
        'Finish setting up your profile to see people.',
      );
    }
    return {
      id: userId,
      gender: profile.gender,
      interestedIn: profile.interestedIn,
      country: profile.country,
      mode: settings.mode,
      facts: profile,
    };
  }
}

export const usesAi = (viewer: Viewer) =>
  viewer.mode === 'discovery' || viewer.mode === 'agent';

const unavailable = () =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ErrorCode.NOT_FOUND,
    'This person is no longer available.',
  );
