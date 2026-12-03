import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { DatingSettingsModule } from '../dating-settings/dating-settings.module.js';
import { DiscoverModule } from '../discover/discover.module.js';
import { UsersModule } from '../users/users.module.js';
import { AiRanker } from './ai-ranker.js';
import { RANKER } from './ranker.js';
import { RecommendationQueueModule } from './recommendation-queue.js';
import { RecommendationsRepository } from './recommendations.repository.js';
import { RecommendationsService } from './recommendations.service.js';

@Module({
  imports: [
    AiModule,
    DiscoverModule,
    UsersModule,
    DatingSettingsModule,
    RecommendationQueueModule,
  ],
  providers: [
    RecommendationsService,
    RecommendationsRepository,
    { provide: RANKER, useClass: AiRanker },
  ],
})
export class RecommendationsModule {}
