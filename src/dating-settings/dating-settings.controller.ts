import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import {
  updateDatingSettingsSchema,
  type UpdateDatingSettings,
} from './dating-settings.schemas.js';
import {
  DatingSettingsService,
  type DatingSettings,
} from './dating-settings.service.js';

@Controller('me/dating-settings')
export class DatingSettingsController {
  constructor(private readonly settings: DatingSettingsService) {}

  @Get()
  getMine(@CurrentUser('id') userId: string): Promise<DatingSettings> {
    return this.settings.getMine(userId);
  }

  @Patch()
  updateMine(
    @CurrentUser('id') userId: string,
    @Body({ schema: updateDatingSettingsSchema }) body: UpdateDatingSettings,
  ): Promise<DatingSettings> {
    return this.settings.updateMine(userId, body);
  }
}
