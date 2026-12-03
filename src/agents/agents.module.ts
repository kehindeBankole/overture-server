import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { DatingSettingsModule } from '../dating-settings/dating-settings.module.js';
import { DiscoverModule } from '../discover/discover.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PhotosModule } from '../photos/photos.module.js';
import { UsersModule } from '../users/users.module.js';
import { AGENT_BRAIN } from './agent-brain.js';
import { AgentLifecycleModule } from './agent-lifecycle.js';
import { AgentWorker } from './agent-worker.js';
import { AgentsController } from './agents.controller.js';
import { AgentsService } from './agents.service.js';
import { AiAgentBrain } from './ai-agent-brain.js';

@Module({
  imports: [
    AiModule,
    AgentLifecycleModule,
    DatingSettingsModule,
    DiscoverModule,
    NotificationsModule,
    PhotosModule,
    UsersModule,
  ],
  controllers: [AgentsController],
  providers: [
    AgentsService,
    AgentWorker,
    { provide: AGENT_BRAIN, useClass: AiAgentBrain },
  ],
})
export class AgentsModule {}
