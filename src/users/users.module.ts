import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatingSettingsModule } from '../dating-settings/dating-settings.module.js';
import { PhotosModule } from '../photos/photos.module.js';
import { RecommendationQueueModule } from '../recommendations/recommendation-queue.js';
import { UserEntity } from './user.entity.js';
import { ProfileOptionsController } from './profile-options.controller.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([UserEntity]),
    DatingSettingsModule,
    PhotosModule,
    RecommendationQueueModule,
  ],
  controllers: [UsersController, ProfileOptionsController],
  providers: [UsersService, UsersRepository],
  exports: [UsersRepository, UsersService],
})
export class UsersModule {}
