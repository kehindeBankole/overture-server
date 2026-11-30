import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { PhotoUrls } from '../photos/photo-urls.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { toPersonCard } from '../users/person-card.js';
import type { MatchesDto } from './matches.dto.js';
import { MatchesRepository } from './matches.repository.js';

@Injectable()
export class MatchesService {
  private readonly logger = new Logger(MatchesService.name);

  constructor(
    private readonly matches: MatchesRepository,
    private readonly photoUrls: PhotoUrls,
    private readonly realtime: RealtimeGateway,
  ) {}

  // Not paginated. If lists grow, add a (matchedAt, matchId) cursor.
  async list(userId: string): Promise<MatchesDto> {
    const rows = await this.matches.findForUser(userId);
    const today = new Date();
    return {
      matches: await Promise.all(
        rows.map(async (row) => ({
          matchId: row.matchId,
          source: row.source,
          matchedAt: row.matchedAt,
          person: toPersonCard(
            row,
            today,
            await this.photoUrls.urlFor(row.photoKey),
          ),
        })),
      ),
    };
  }

  async unmatch(userId: string, matchId: string): Promise<void> {
    const otherUserId = await this.matches.unmatch(userId, matchId);
    if (!otherUserId) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ErrorCode.NOT_FOUND,
        'This match is no longer available.',
      );
    }
    // Also notifies the unmatcher's other devices.
    for (const id of [otherUserId, userId]) {
      this.realtime.sendTo(id, { event: 'match.removed', data: { matchId } });
    }
  }

  // Safe to run on every instance at once: deleting the same rows twice is harmless.
  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async purgeUnmatched(): Promise<void> {
    const deleted = await this.matches.purgeUnmatched();
    if (deleted)
      this.logger.log(`Purged ${deleted} matches unmatched 30+ days ago`);
  }
}
