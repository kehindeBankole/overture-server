import { Module } from '@nestjs/common';
import { DatingSettingsModule } from '../dating-settings/dating-settings.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PhotosModule } from '../photos/photos.module.js';
import { UsersModule } from '../users/users.module.js';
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
  ],
  controllers: [DiscoverController, PeopleController],
  providers: [DiscoverService, DiscoverRepository],
  exports: [DiscoverService], // used by Home for the likes and Saved counts
})
export class DiscoverModule {}
