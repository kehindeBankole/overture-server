import { Injectable, Module } from '@nestjs/common';
import { DataSource } from 'typeorm';

// Two runs for one person are at least this far apart, so a burst of profile edits
// or feed reloads costs one model call.
const COOLDOWN = '5 minutes';
// A run that has been "started" this long is assumed dead and is picked up again.
const STALE_RUN = '10 minutes';

export interface ClaimedRun {
  userId: string;
  // Text, not a Date: a Date drops the microseconds finish() compares against.
  startedAt: string;
}

@Injectable()
export class RecommendationQueue {
  constructor(private readonly db: DataSource) {}

  // A request made while a run is in progress is kept, so that run's results don't
  // swallow changes made after it read the profiles.
  async request(userId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO recommendation_runs (user_id, requested_at) VALUES ($1, now())
       ON CONFLICT (user_id) DO UPDATE SET requested_at =
         CASE WHEN recommendation_runs.started_at IS NOT NULL THEN now()
              ELSE COALESCE(recommendation_runs.requested_at, now()) END`,
      [userId],
    );
  }

  // Swiping is the sign someone still uses the feed; nobody else is worth paying for.
  async requestNightly(): Promise<number> {
    const [, count] = await this.db.query<[unknown[], number]>(
      `UPDATE recommendation_runs r SET requested_at = now()
        WHERE requested_at IS NULL
          AND finished_at < now() - interval '20 hours'
          AND EXISTS (SELECT 1 FROM swipes w
                       WHERE w.swiper_id = r.user_id
                         AND w.decided_at > now() - interval '7 days')
        RETURNING 1`,
    );
    return count;
  }

  async claim(limit: number): Promise<ClaimedRun[]> {
    const [runs] = await this.db.query<[ClaimedRun[], number]>(
      `UPDATE recommendation_runs SET started_at = now()
        WHERE user_id IN (
              SELECT user_id FROM recommendation_runs
               WHERE requested_at IS NOT NULL
                 AND (started_at IS NULL OR started_at < now() - $2::interval)
                 AND (finished_at IS NULL OR finished_at < now() - $3::interval)
               ORDER BY requested_at
               LIMIT $1
               FOR UPDATE SKIP LOCKED)
        RETURNING user_id AS "userId", started_at::text AS "startedAt"`,
      [limit, STALE_RUN, COOLDOWN],
    );
    return runs;
  }

  async finish(
    run: ClaimedRun,
    outcome: { model: string | null; error: string | null },
  ): Promise<void> {
    await this.db.query(
      `UPDATE recommendation_runs
          SET requested_at = CASE WHEN requested_at > $2::timestamptz THEN requested_at END,
              started_at = NULL, finished_at = now(), model = $3, error = $4
        WHERE user_id = $1`,
      [run.userId, run.startedAt, outcome.model, outcome.error?.slice(0, 500)],
    );
  }
}

// Kept apart from the worker so Users and Dating settings can ask for a run without
// depending on Discover.
@Module({
  providers: [RecommendationQueue],
  exports: [RecommendationQueue],
})
export class RecommendationQueueModule {}
