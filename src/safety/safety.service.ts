import { AgentLifecycle } from '../agents/agent-lifecycle.js';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PhotoUrls } from '../photos/photo-urls.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { toPersonCard } from '../users/person-card.js';
import type { BlockedListDto, ReportReasonsDto } from './safety.dto.js';
import { SafetyRepository, type NewReport } from './safety.repository.js';
import { REPORT_REASON_LABELS, type ReportBody } from './safety.schemas.js';

@Injectable()
export class SafetyService {
  constructor(
    private readonly safety: SafetyRepository,
    private readonly photoUrls: PhotoUrls,
    private readonly realtime: RealtimeGateway,
    private readonly notifications: NotificationsService,
    private readonly agents: AgentLifecycle,
  ) {}

  // Blocking is idempotent and answers the same whether or not they blocked you
  // first, so it can't be used to find out.
  async block(blockerId: string, blockedId: string): Promise<void> {
    await this.blockAndMaybeReport(blockerId, blockedId);
  }

  // Every report also blocks: nobody should have to keep seeing someone they reported.
  async report(
    reporterId: string,
    reportedId: string,
    body: ReportBody,
  ): Promise<void> {
    await this.blockAndMaybeReport(reporterId, reportedId, {
      reason: body.reason,
      details: body.details ?? null,
      messageId: body.messageId ?? null,
    });
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.safety.unblock(blockerId, blockedId);
  }

  async blocked(blockerId: string): Promise<BlockedListDto> {
    const rows = await this.safety.findBlocked(blockerId);
    const today = new Date();
    return {
      blocked: await Promise.all(
        rows.map(async (row) => ({
          person: toPersonCard(
            row,
            today,
            await this.photoUrls.urlFor(row.photoKey),
          ),
          blockedAt: row.blockedAt,
        })),
      ),
    };
  }

  reportReasons(): ReportReasonsDto {
    return {
      reasons: Object.entries(REPORT_REASON_LABELS).map(([key, label]) => ({
        key,
        label,
      })),
    };
  }

  private async blockAndMaybeReport(
    userId: string,
    targetId: string,
    report?: NewReport,
  ): Promise<void> {
    if (userId === targetId) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.BAD_REQUEST,
        "You can't block yourself.",
      );
    }
    if (!(await this.safety.userExists(targetId))) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        ErrorCode.NOT_FOUND,
        'This person is no longer available.',
      );
    }
    const { endedMatchId } = await this.safety.block(userId, targetId, report);
    await this.agents.endPair(userId, targetId);

    // The blocked person sees an ordinary unmatch, never that it was a block.
    if (endedMatchId) {
      for (const id of [targetId, userId]) {
        this.realtime.sendTo(id, {
          event: 'match.removed',
          data: { matchId: endedMatchId },
        });
      }
    }
    // Their like notification, if any, is now hidden.
    await this.notifications.refreshBadge(userId);
  }
}
