import { Body, Controller, Get, Patch } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { DatingSettingsService } from '../dating-settings/dating-settings.service.js';
import { PhotosService } from '../photos/photos.service.js';
import { onboardingStep } from './onboarding-step.js';
import type { FullProfile, User } from './user.js';
import {
  toOwnCard,
  toProfileResponse,
  type MeResponseDto,
} from './users.dto.js';
import { updateProfileSchema, type UpdateProfile } from './users.schemas.js';
import { UsersService } from './users.service.js';

// GET returns everything the client needs on launch in one request. PATCH returns the
// same shape so the client gets the updated onboardingStep without a second call.
@Controller('me')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly datingSettings: DatingSettingsService,
    private readonly photos: PhotosService,
  ) {}

  @Get()
  async getMe(@CurrentUser() user: User): Promise<MeResponseDto> {
    return this.toResponse(user, await this.users.getProfile(user.id));
  }

  @Patch()
  async updateMe(
    @CurrentUser() user: User,
    @Body({ schema: updateProfileSchema }) body: UpdateProfile,
  ): Promise<MeResponseDto> {
    return this.toResponse(user, await this.users.updateProfile(user.id, body));
  }

  private async toResponse(
    user: User,
    profile: FullProfile,
  ): Promise<MeResponseDto> {
    const [datingSettings, { photos }] = await Promise.all([
      this.datingSettings.getMine(user.id),
      this.photos.list(user.id),
    ]);
    return {
      user: { id: user.id, email: user.email },
      profile: toProfileResponse(profile),
      photos,
      // Built by the same function as Discover cards so the preview can't drift from
      // what others see.
      card: toOwnCard(user.id, profile, photos[0]?.url ?? null),
      datingSettings,
      onboardingStep: onboardingStep(profile, datingSettings, photos.length),
    };
  }
}
