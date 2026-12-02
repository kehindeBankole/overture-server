import { Module } from '@nestjs/common';
import { DatingSettingsModule } from '../dating-settings/dating-settings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PhotosModule } from '../photos/photos.module.js';
import { UsersModule } from '../users/users.module.js';
import { RecommendationQueueModule } from '../recommendations/recommendation-queue.js';
import { DiscoverController } from './discover.controller.js';
import { DiscoverRepository } from './discover.repository.js';
import { DiscoverService } from './discover.service.js';
import { PeopleController } from './people.controller.js';

@Module({
  imports: [
    UsersModule,
    DatingSettingsModule,
    PhotosModule,
    NotificationsModule,
    RecommendationQueueModule,
  ],
  controllers: [DiscoverController, PeopleController],
  providers: [DiscoverService, DiscoverRepository],
  // Home uses the likes and Saved counts; the ranking worker reads the same feed.
  exports: [DiscoverService, DiscoverRepository],
})
export class DiscoverModule {}
