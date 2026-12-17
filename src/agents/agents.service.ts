import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { DatingSettingsService } from '../dating-settings/dating-settings.service.js';
import { DiscoverService } from '../discover/discover.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PhotoUrls } from '../photos/photo-urls.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { RELATIONSHIP_GOALS } from '../users/profile-options.js';
import { ageOn } from '../users/user.js';
import { UsersRepository } from '../users/users.repository.js';
import type { AgentStage, EndedReason } from './agent-conversation.entity.js';
import { AgentLifecycle } from './agent-lifecycle.js';
import { SHARED_ORDER } from './agent-profile.js';
import { endedReasonOf, introOf, statusOf } from './agent-view.js';
import type {
  AgentConversationDetailDto,
  AgentConversationDto,
  AgentMessageDto,
  AgentStatusDto,
  IntroResultDto,
  TakeOverDto,
} from './agents.dto.js';
import {
  AgentsRepository,
  type ActionOutcome,
  type ConversationRow,
} from './agents.repository.js';
import type { ConversationsQuery } from './agents.schemas.js';

// Talking, or waiting for the other person after your Go ahead.
export const MAX_ACTIVE_CONVERSATIONS = 3;

@Injectable()
export class AgentsService {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly lifecycle: AgentLifecycle,
    private readonly users: UsersRepository,
    private readonly datingSettings: DatingSettingsService,
    private readonly discover: DiscoverService,
    private readonly notifications: NotificationsService,
    private readonly photoUrls: PhotoUrls,
    private readonly realtime: RealtimeGateway,
  ) {}

  async status(userId: string): Promise<AgentStatusDto> {
    const [settings, paused, profile, rows, active] = await Promise.all([
      this.datingSettings.getMine(userId),
      this.agents.isPaused(userId),
      this.users.findProfile(userId),
      this.agents.findForUser(userId),
      this.agents.countCommitted(userId),
    ]);
    const statuses = rows.map((row) => ({
      status: statusOf(row),
      intro: introOf(row),
    }));
    const goal = profile?.relationshipGoal;
    return {
      status: settings.mode !== 'agent' ? 'off' : paused ? 'paused' : 'active',
      activeConversations: active,
      awaitingYou: statuses.filter((s) => s.status === 'awaiting_you').length,
      suggestedIntros: statuses.filter((s) => s.intro?.state === 'suggested')
        .length,
      knows: {
        aboutYou: {
          profileComplete: profile?.status === 'complete',
          promptAnswers: profile?.prompts.length ?? 0,
          lookingFor: Boolean(settings.lookingFor),
        },
        whatYouWant: goal ? RELATIONSHIP_GOALS.labels[goal] : null,
        boundaries: settings.sharedTopics.length,
      },
    };
  }

  // Pausing keeps every conversation; the worker skips them until resumed.
  async setStatus(
    userId: string,
    status: 'active' | 'paused',
  ): Promise<AgentStatusDto> {
    const settings = await this.datingSettings.getMine(userId);
    if (settings.mode !== 'agent') {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.AGENT_MODE_OFF,
        'Switch to Agent mode to use your agent.',
      );
    }
    await this.agents.setPaused(userId, status === 'paused');
    this.realtime.sendTo(userId, {
      event: 'agent.status.changed',
      data: { status },
    });
    return this.status(userId);
  }

  async list(
    userId: string,
    query: ConversationsQuery,
  ): Promise<AgentConversationDto[]> {
    const rows = await this.agents.findForUser(userId);
    return Promise.all(
      rows
        .filter((row) => !query.status || statusOf(row) === query.status)
        .map((row) => this.toDto(row)),
    );
  }

  async detail(
    userId: string,
    conversationId: string,
  ): Promise<AgentConversationDetailDto> {
    return this.toDetail(await this.find(userId, conversationId));
  }

  // Nothing before the agents started, so a proposal shows an empty transcript.
  async messages(
    userId: string,
    conversationId: string,
  ): Promise<AgentMessageDto[]> {
    const row = await this.find(userId, conversationId);
    const messages = await this.agents.findMessages(conversationId);
    return messages.map((message) => ({
      id: message.id,
      from: message.side === row.side ? 'your_agent' : 'their_agent',
      text: message.text,
      createdAt: message.createdAt,
    }));
  }

  async start(
    userId: string,
    conversationId: string,
  ): Promise<AgentConversationDetailDto> {
    const settings = await this.datingSettings.getMine(userId);
    if (settings.mode !== 'agent') {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.AGENT_MODE_OFF,
        'Switch to Agent mode to use your agent.',
      );
    }
    const outcome = expect(
      await this.agents.goAhead(
        userId,
        conversationId,
        MAX_ACTIVE_CONVERSATIONS,
      ),
    );
    if (outcome === 'limit') {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.AGENT_LIMIT_REACHED,
        `Your agent is in ${MAX_ACTIVE_CONVERSATIONS} conversations. Stop one to start this.`,
      );
    }
    // Until it starts, the other person sees nothing change.
    if (outcome.started) {
      await this.lifecycle.changed(conversationId, [outcome.otherUserId]);
    }
    return this.detail(userId, conversationId);
  }

  async skip(userId: string, conversationId: string): Promise<void> {
    await this.endMine(userId, conversationId, ['proposed'], 'skipped');
  }

  async dismissIntro(userId: string, conversationId: string): Promise<void> {
    await this.endMine(userId, conversationId, ['intro'], 'dismissed');
  }

  async stop(userId: string, conversationId: string): Promise<void> {
    const { otherUserId } = expect(
      await this.agents.endBoth(userId, conversationId, 'stopped'),
    );
    await this.lifecycle.changed(conversationId, [otherUserId]);
  }

  // Ends the agents' talk and hands the decision back: the card opens their profile
  // for Like or Pass. The conversation ends even if they are no longer available.
  async takeOver(userId: string, conversationId: string): Promise<TakeOverDto> {
    const { otherUserId } = expect(
      await this.agents.endBoth(userId, conversationId, 'taken_over'),
    );
    await this.lifecycle.changed(conversationId, [otherUserId]);
    return { card: await this.discover.person(userId, otherUserId) };
  }

  async requestIntro(
    userId: string,
    conversationId: string,
  ): Promise<IntroResultDto> {
    const outcome = expect(
      await this.agents.requestIntro(userId, conversationId),
    );
    const other = outcome.otherUserId;
    if (outcome.matched) {
      // The person who asked second learns from the response; the other is told.
      await this.notifications.newMatch(other, userId, outcome.matchId);
      this.realtime.sendTo(other, {
        event: 'match.new',
        data: { matchId: outcome.matchId, source: 'agent_intro' },
      });
      await this.lifecycle.changed(conversationId, [other]);
      return { matched: true, matchId: outcome.matchId };
    }
    // Asked while the agents were still talking: the other person gets the intro
    // as a suggestion, never told that this person asked first.
    if (outcome.suggestedToThem) {
      await this.notifications.agentIntro(other, userId, conversationId);
      this.realtime.sendTo(other, {
        event: 'agent.intro.suggested',
        data: { conversationId },
      });
      await this.lifecycle.changed(conversationId, [other]);
    }
    return { matched: false };
  }

  private async endMine(
    userId: string,
    conversationId: string,
    stages: AgentStage[],
    reason: EndedReason,
  ): Promise<void> {
    expect(await this.agents.endMine(userId, conversationId, stages, reason));
  }

  private async find(
    userId: string,
    conversationId: string,
  ): Promise<ConversationRow> {
    const [row] = await this.agents.findForUser(userId, conversationId);
    if (!row) throw notFound();
    return row;
  }

  private async toDto(row: ConversationRow): Promise<AgentConversationDto> {
    return {
      id: row.conversationId,
      person: {
        userId: row.id,
        firstName: row.displayName,
        age: ageOn(row.dateOfBirth, new Date()),
        area: row.area,
        photoUrl: await this.photoUrls.urlFor(row.photoKey),
      },
      status: statusOf(row),
      summary: row.summary,
      messageCount: row.messageCount,
      updatedAt: row.updatedAt,
      goAheadAt: row.goAheadAt,
      intro: introOf(row),
    };
  }

  private async toDetail(
    row: ConversationRow,
  ): Promise<AgentConversationDetailDto> {
    return {
      ...(await this.toDto(row)),
      startedAt: row.startedAt,
      endedReason: endedReasonOf(row),
      whyItCouldWork: row.whyItCouldWork,
      stillChecking: row.stillChecking,
      shared: SHARED_ORDER.filter((label) => row.shared.includes(label)),
    };
  }
}

function expect<T>(outcome: ActionOutcome<T>): T {
  if (outcome === 'not_found') throw notFound();
  if (outcome === 'ended') {
    throw new AppException(
      HttpStatus.CONFLICT,
      ErrorCode.CONVERSATION_ENDED,
      'This conversation has already ended.',
    );
  }
  return outcome;
}

const notFound = () =>
  new AppException(
    HttpStatus.NOT_FOUND,
    ErrorCode.NOT_FOUND,
    'Conversation not found.',
  );
