import { AgentLifecycleModule } from '../agents/agent-lifecycle.js';
import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PhotosModule } from '../photos/photos.module.js';
import { SafetyController } from './safety.controller.js';
import { SafetyRepository } from './safety.repository.js';
import { SafetyService } from './safety.service.js';

// Blocks are enforced where people are read, not here: the shared ELIGIBLE filter in
// Discover and the notifications filter both exclude blocked pairs.
@Module({
  imports: [PhotosModule, NotificationsModule, AgentLifecycleModule],
  controllers: [SafetyController],
  providers: [SafetyService, SafetyRepository],
})
export class SafetyModule {}
