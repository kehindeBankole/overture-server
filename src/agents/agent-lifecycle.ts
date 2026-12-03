import { Injectable, Module } from '@nestjs/common';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import type { EndedReason } from './agent-conversation.entity.js';
import { statusOf } from './agent-view.js';
import { AgentsRepository } from './agents.repository.js';

// Ends agent conversations when something outside the agent feature changes: a mode
// switch or a block. Kept apart so those modules don't depend on the whole agent.
@Injectable()
export class AgentLifecycle {
  constructor(
    private readonly agents: AgentsRepository,
    private readonly realtime: RealtimeGateway,
  ) {}

  async endAllFor(userId: string, reason: EndedReason): Promise<void> {
    const ended = await this.agents.endAllFor(userId, reason);
    for (const { conversationId, otherUserId } of ended) {
      await this.changed(conversationId, [userId, otherUserId]);
    }
  }

  // No events: a blocked pair's conversation disappears from both lists anyway.
  async endPair(blockerId: string, blockedId: string): Promise<void> {
    await this.agents.endPair(blockerId, blockedId);
  }

  // Each person gets their own view: status and summary differ per side.
  async changed(conversationId: string, userIds: string[]): Promise<void> {
    for (const userId of userIds) {
      if (!this.realtime.isOnline(userId)) continue;
      const [row] = await this.agents.findForUser(userId, conversationId);
      if (!row) continue;
      this.realtime.sendTo(userId, {
        event: 'agent.conversation.updated',
        data: {
          conversationId,
          status: statusOf(row),
          summary: row.summary,
          messageCount: row.messageCount,
          updatedAt: row.updatedAt,
        },
      });
    }
  }
}

@Module({
  providers: [AgentLifecycle, AgentsRepository],
  exports: [AgentLifecycle, AgentsRepository],
})
export class AgentLifecycleModule {}
