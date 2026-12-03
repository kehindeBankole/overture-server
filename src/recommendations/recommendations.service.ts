import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { DatingSettingsService } from '../dating-settings/dating-settings.service.js';
import {
  DiscoverRepository,
  type Viewer,
} from '../discover/discover.repository.js';
import { DiscoverService, usesAi } from '../discover/discover.service.js';
import { UsersRepository } from '../users/users.repository.js';
import { MAX_REASONS, REASON_MAX_LENGTH } from './recommendation.entity.js';
import {
  RecommendationQueue,
  type ClaimedRun,
} from './recommendation-queue.js';
import { RecommendationsRepository } from './recommendations.repository.js';
import {
  RANKER,
  cleanRanking,
  describeForRanking,
  type Ranker,
} from './ranker.js';

// One model call ranks this many people. More would cost more per call for people
// the viewer may never scroll to; the next run picks up the rest.
export const CANDIDATES_PER_RUN = 50;
const PARALLEL_RUNS = 2;

@Injectable()
export class RecommendationsService {
  private readonly logger = new Logger(RecommendationsService.name);
  private draining: Promise<void> | null = null;

  constructor(
    @Inject(RANKER) private readonly ranker: Ranker,
    private readonly queue: RecommendationQueue,
    private readonly recommendations: RecommendationsRepository,
    private readonly discover: DiscoverService,
    private readonly feed: DiscoverRepository,
    private readonly users: UsersRepository,
    private readonly datingSettings: DatingSettingsService,
  ) {}

  @Interval(15_000)
  async tick(): Promise<void> {
    if (!this.ranker.enabled || this.draining) return;
    await this.runDue();
  }

  // A fresh ranking each night picks up anyone who joined since.
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async nightly(): Promise<void> {
    if (!this.ranker.enabled) return;
    const count = await this.queue.requestNightly();
    if (count) this.logger.log(`Queued ${count} nightly rankings`);
  }

  // Waits for a drain already running before starting one, so a caller sees every
  // run that was due when it called.
  async runDue(): Promise<void> {
    while (this.draining) await this.draining;
    this.draining = this.drain().finally(() => (this.draining = null));
    return this.draining;
  }

  private async drain(): Promise<void> {
    for (;;) {
      const runs = await this.queue.claim(PARALLEL_RUNS);
      if (!runs.length) return;
      await Promise.all(runs.map((run) => this.run(run)));
    }
  }

  private async run(run: ClaimedRun): Promise<void> {
    try {
      const viewer = await this.discover.viewer(run.userId).catch(() => null);
      // Not finished onboarding, or switched to Manual: nothing to rank.
      if (viewer && usesAi(viewer)) await this.rankFor(viewer);
      await this.queue.finish(run, { model: this.ranker.model, error: null });
    } catch (error) {
      this.logger.warn(`Ranking for ${run.userId} failed: ${String(error)}`);
      await this.queue.finish(run, {
        model: this.ranker.model,
        error: String(error),
      });
    }
  }

  private async rankFor(viewer: Viewer): Promise<void> {
    const [profile, settings, rows] = await Promise.all([
      this.users.findProfile(viewer.id),
      this.datingSettings.getMine(viewer.id),
      this.feed.findCandidates(viewer, CANDIDATES_PER_RUN, false),
    ]);
    if (!profile?.dateOfBirth || !rows.length) {
      await this.recommendations.replaceFor(viewer.id, []);
      return;
    }

    // Short refs instead of user ids: fewer tokens, and no ids leave the server.
    const idByRef = new Map(rows.map((row, i) => [`p${i + 1}`, row.id]));
    const today = new Date();
    const answer = await this.ranker.rank({
      viewer: {
        ...describeForRanking(
          'viewer',
          { ...profile, dateOfBirth: profile.dateOfBirth },
          today,
        ),
        ...(settings.lookingFor ? { lookingFor: settings.lookingFor } : {}),
      },
      candidates: rows.map((row, i) =>
        describeForRanking(`p${i + 1}`, row, today),
      ),
    });
    const ranked = cleanRanking(answer, new Set(idByRef.keys()), {
      maxReasons: MAX_REASONS,
      maxLength: REASON_MAX_LENGTH,
    });
    await this.recommendations.replaceFor(
      viewer.id,
      ranked.map(({ ref, reasons }) => ({
        candidateId: idByRef.get(ref)!,
        reasons,
      })),
    );
  }
}
