import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import {
  ageOn,
  isComplete,
  MINIMUM_AGE,
  type FullProfile,
  type Profile,
} from './user.js';
import { RecommendationQueue } from '../recommendations/recommendation-queue.js';
import { UsersRepository } from './users.repository.js';
import type { UpdateProfile } from './users.schemas.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly users: UsersRepository,
    private readonly recommendations: RecommendationQueue,
  ) {}

  async getProfile(userId: string): Promise<FullProfile> {
    const profile = await this.users.findProfile(userId);
    if (!profile) throw new NotFoundException('Profile not found');
    return profile;
  }

  async updateProfile(
    userId: string,
    changes: UpdateProfile,
  ): Promise<FullProfile> {
    const profile = await this.getProfile(userId);

    if (changes.dateOfBirth !== undefined) {
      this.assertDateOfBirthCanChange(profile, changes.dateOfBirth);
    }

    const status = isComplete({ ...profile, ...changes })
      ? 'complete'
      : 'draft';
    const saved = await this.users.updateProfile(userId, {
      ...changes,
      status,
    });
    if (!saved) throw new NotFoundException('Profile not found'); // deleted concurrently
    await this.recommendations.request(userId);
    return saved;
  }

  private assertDateOfBirthCanChange(
    profile: Profile,
    dateOfBirth: string,
  ): void {
    // Final once set, so nobody can edit their way past the 18+ check at sign-up.
    if (profile.dateOfBirth !== null && dateOfBirth !== profile.dateOfBirth) {
      throw new AppException(
        HttpStatus.CONFLICT,
        ErrorCode.DOB_LOCKED,
        'Date of birth cannot be changed.',
      );
    }
    // Only reachable for accounts created without a date of birth.
    if (ageOn(dateOfBirth, new Date()) < MINIMUM_AGE) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.UNDER_18,
        `You must be at least ${MINIMUM_AGE}`,
      );
    }
  }
}
