import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DatingSettingsController } from './dating-settings.controller.js';
import { DatingSettingsEntity } from './dating-settings.entity.js';
import { DatingSettingsService } from './dating-settings.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([DatingSettingsEntity])],
  controllers: [DatingSettingsController],
  providers: [DatingSettingsService],
  exports: [DatingSettingsService], // used by GET /me
})
export class DatingSettingsModule {}
