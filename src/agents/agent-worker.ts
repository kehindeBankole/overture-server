import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression, Interval } from '@nestjs/schedule';
import { DatingSettingsService } from '../dating-settings/dating-settings.service.js';
import { SHARED_TOPICS } from '../dating-settings/dating-settings.entity.js';
import { DiscoverRepository } from '../discover/discover.repository.js';
import { DiscoverService } from '../discover/discover.service.js';
import { reasonsFor } from '../discover/reasons.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { UsersRepository } from '../users/users.repository.js';
import {
  AGENT_BRAIN,
  type AgentBrain,
  type AgentNotes,
  type TranscriptLine,
} from './agent-brain.js';
import {
  AGENT_MESSAGE_MAX_LENGTH,
  MAX_NOTES,
  NOTE_MAX_LENGTH,
  type Side,
} from './agent-conversation.entity.js';
import { AgentLifecycle } from './agent-lifecycle.js';
import { shareableProfile, type AgentProfile } from './agent-profile.js';
import { AgentsRepository, type TurnContext } from './agents.repository.js';

export const MESSAGES_PER_CONVERSATION = 12;
export const PROPOSALS_PER_DAY = 5;
const PROPOSAL_DAYS = 3;
const INTRO_DAYS = 7;
const PARALLEL_TURNS = 2;
const CANDIDATES_TO_CONSIDER = 50;

// Runs the agents in the background, so they carry on while the app is closed.
@Injectable()
export class AgentWorker {
  private readonly logger = new Logger(AgentWorker.name);
  private draining: Promise<void> | null = null;

  constructor(
    @Inject(AGENT_BRAIN) private readonly brain: AgentBrain,
    private readonly agents: AgentsRepository,
    private readonly lifecycle: AgentLifecycle,
    private readonly discover: DiscoverService,
    private readonly feed: DiscoverRepository,
    private readonly users: UsersRepository,
    private readonly datingSettings: DatingSettingsService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  @Cron(CronExpression.EVERY_HOUR)
  async proposeDue(): Promise<void> {
    if (!this.brain.enabled) return;
    for (const userId of await this.agents.findDueForProposals(100)) {
      await this.proposeFor(userId).catch((error: unknown) =>
        this.logger.warn(`Proposals for ${userId} failed: ${String(error)}`),
      );
    }
  }

  // Picks the best-ranked people who also have their agent on. Nothing is said to
  // anyone until both people tap Go ahead.
  async proposeFor(userId: string): Promise<void> {
    const viewer = await this.discover.viewer(userId).catch(() => null);
    if (viewer?.mode !== 'agent') return;
    await this.agents.markProposed(userId);
    const room =
      PROPOSALS_PER_DAY - (await this.agents.countProposedToday(userId));
    if (room <= 0) return;

    const rows = await this.feed.findCandidates(
      viewer,
      CANDIDATES_TO_CONSIDER,
      true,
    );
    const allowed = new Set(
      await this.agents.filterProposable(
        userId,
        rows.map((row) => row.id),
        PROPOSALS_PER_DAY,
      ),
    );
    for (const row of rows.filter((r) => allowed.has(r.id)).slice(0, room)) {
      const mine = row.aiReasons ?? reasonsFor(viewer.facts, row, 'agent');
      const theirs =
        (await this.agents.findAiReasons(row.id, userId)) ??
        reasonsFor(row, viewer.facts, 'agent');
      const conversationId = await this.agents.createProposal(
        { userId, summary: mine[0] ?? null, whyItCouldWork: mine, shared: [] },
        {
          userId: row.id,
          summary: theirs[0] ?? null,
          whyItCouldWork: theirs,
          shared: [],
        },
      );
      if (!conversationId) continue;
      for (const [to, about] of [
        [userId, row.id],
        [row.id, userId],
      ]) {
        await this.notifications.agentProposed(to, about, conversationId);
        this.realtime.sendTo(to, {
          event: 'agent.proposed',
          data: { conversationId },
        });
      }
    }
  }

  @Interval(15_000)
  async tick(): Promise<void> {
    if (!this.brain.enabled || this.draining) return;
    await this.runDue();
  }

  async runDue(): Promise<void> {
    while (this.draining) await this.draining;
    this.draining = this.drain().finally(() => (this.draining = null));
    return this.draining;
  }

  private async drain(): Promise<void> {
    for (;;) {
      const ids = await this.agents.claimTurns(PARALLEL_TURNS);
      if (!ids.length) return;
      await Promise.all(ids.map((id) => this.run(id)));
    }
  }

  private async run(conversationId: string): Promise<void> {
    try {
      const turn = await this.agents.loadTurn(conversationId);
      if (!turn) return;
      if (turn.stage === 'talking') await this.talk(turn);
      else await this.judge(turn);
    } catch (error) {
      this.logger.warn(`Agent turn ${conversationId} failed: ${String(error)}`);
      const closedFor = await this.agents.failTurn(
        conversationId,
        String(error),
      );
      if (closedFor.length) {
        await this.lifecycle.changed(conversationId, closedFor);
      }
    }
  }

  private async talk(turn: TurnContext): Promise<void> {
    const speaker = turn.nextSpeaker;
    const speakerId = turn.users[speaker];
    const { profile, shared } = await this.profileFor(speakerId, false);
    const answer = await this.brain.turn({
      person: profile,
      transcript: transcriptFor(turn, speaker),
      messagesLeft: MESSAGES_PER_CONVERSATION - turn.messageCount,
    });
    const message = answer.message.trim().slice(0, AGENT_MESSAGE_MAX_LENGTH);
    if (!message) throw new Error('Empty agent message');
    const saved = await this.agents.saveTurn(
      turn.id,
      speaker,
      speakerId,
      { message, notes: cleanNotes(answer.notes), shared },
      turn.messageCount + 1 >= MESSAGES_PER_CONVERSATION,
    );
    if (saved) {
      await this.lifecycle.changed(turn.id, [turn.users.a, turn.users.b]);
    }
  }

  private async judge(turn: TurnContext): Promise<void> {
    const verdicts = await Promise.all(
      (['a', 'b'] as const).map(async (side) => {
        const userId = turn.users[side];
        const [{ profile }, settings] = await Promise.all([
          this.profileFor(userId, true),
          this.datingSettings.getMine(userId),
        ]);
        const verdict = await this.brain.verdict({
          person: settings.lookingFor
            ? { ...profile, lookingFor: settings.lookingFor }
            : profile,
          transcript: transcriptFor(turn, side),
        });
        return { userId, verdict: { ...verdict, ...cleanNotes(verdict) } };
      }),
    );
    const outcome = await this.agents.saveVerdicts(turn.id, verdicts);
    if (!outcome) return;
    if (outcome === 'intro') {
      for (const [to, about] of [
        [turn.users.a, turn.users.b],
        [turn.users.b, turn.users.a],
      ]) {
        await this.notifications.agentIntro(to, about, turn.id);
        this.realtime.sendTo(to, {
          event: 'agent.intro.suggested',
          data: { conversationId: turn.id },
        });
      }
    }
    await this.lifecycle.changed(turn.id, [turn.users.a, turn.users.b]);
  }

  // While talking, only what the person allowed. For the private verdict the agent
  // may weigh everything its own person told the app.
  private async profileFor(
    userId: string,
    everything: boolean,
  ): Promise<{ profile: AgentProfile; shared: string[] }> {
    const [person, settings] = await Promise.all([
      this.users.findProfile(userId),
      this.datingSettings.getMine(userId),
    ]);
    if (!person?.displayName || !person.dateOfBirth) {
      throw new Error('Profile is not complete');
    }
    return shareableProfile(
      {
        ...person,
        displayName: person.displayName,
        dateOfBirth: person.dateOfBirth,
      },
      everything ? SHARED_TOPICS : settings.sharedTopics,
      new Date(),
    );
  }

  @Cron(CronExpression.EVERY_HOUR)
  async expireDue(): Promise<void> {
    const expired = await this.agents.expire(PROPOSAL_DAYS, INTRO_DAYS);
    for (const { conversationId, userIds } of expired) {
      await this.lifecycle.changed(conversationId, userIds);
    }
  }
}

function transcriptFor(turn: TurnContext, side: Side): TranscriptLine[] {
  return turn.transcript.map((line) => ({
    from: line.side === side ? 'you' : 'other_agent',
    text: line.text,
  }));
}

// The model's notes are checked like user input before anyone sees them.
function cleanNotes(notes: AgentNotes): AgentNotes {
  const list = (items: string[]) =>
    items
      .map((item) => item.trim())
      .filter((item) => item && item.length <= NOTE_MAX_LENGTH)
      .slice(0, MAX_NOTES);
  return {
    summary: notes.summary.trim().slice(0, NOTE_MAX_LENGTH),
    whyItCouldWork: list(notes.whyItCouldWork),
    stillChecking: list(notes.stillChecking),
  };
}
