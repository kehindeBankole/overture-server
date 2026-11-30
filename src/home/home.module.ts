import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module.js';
import { DatingSettingsModule } from '../dating-settings/dating-settings.module.js';
import { DiscoverModule } from '../discover/discover.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { UsersModule } from '../users/users.module.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';

// Owns no data; it only composes other modules.
@Module({
  imports: [
    UsersModule,
    DatingSettingsModule,
    DiscoverModule,
    ChatModule,
    NotificationsModule,
  ],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
