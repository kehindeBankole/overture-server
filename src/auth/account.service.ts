import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { PhotosService } from '../photos/photos.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import { UsersRepository } from '../users/users.repository.js';
import type { ChangePassword } from './account.schemas.js';
import { MIN_PASSWORD_LENGTH } from './auth.schemas.js';
import type { SessionDto } from './auth.service.js';

@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly photos: PhotosService,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly realtime: RealtimeGateway,
  ) {}

  // Requires the current password so an unlocked phone isn't enough to lock the owner
  // out. revokeAll() also ends this device's session, so a fresh one is returned.
  async changePassword(
    userId: string,
    { currentPassword, newPassword }: ChangePassword,
  ): Promise<SessionDto> {
    const hash = await this.users.findPasswordHash(userId);
    if (
      !(await this.passwordHasher.verify(currentPassword, hash ?? undefined))
    ) {
      // 400 rather than 401: clients treat any 401 as an expired session and sign out.
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.INVALID_CURRENT_PASSWORD,
        'Your current password is incorrect.',
        [
          {
            path: 'currentPassword',
            message: 'Your current password is incorrect.',
          },
        ],
      );
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.WEAK_PASSWORD,
        `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
    }
    await this.users.updatePasswordHash(
      userId,
      await this.passwordHasher.hash(newPassword),
    );
    await this.tokens.revokeAll(userId);
    return this.tokens.issue(userId, { method: 'password' });
  }

  // Storage keys are read first because the photo rows cascade away with the user.
  // Outstanding access tokens stop working too, since every request reloads the user.
  // Files are deleted last: a storage failure leaves orphaned files, never a
  // half-deleted account.
  async deleteAccount(userId: string): Promise<void> {
    const storageKeys = await this.photos.storageKeysFor(userId);
    await this.users.deleteById(userId);
    await this.tokens.revokeAll(userId);
    this.realtime.disconnect(userId);
    await this.photos.deleteFiles(storageKeys);
    this.logger.log(
      `Account deleted (${storageKeys.length} photo files removed)`,
    );
  }
}
