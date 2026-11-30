import { HttpStatus, Injectable } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, type Repository } from 'typeorm';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import { ageOn, MINIMUM_AGE } from '../users/user.js';
import { UserEntity } from '../users/user.entity.js';
import { UsersRepository } from '../users/users.repository.js';
import {
  MIN_PASSWORD_LENGTH,
  type Credentials,
  type Registration,
} from './auth.schemas.js';

export interface SessionDto {
  accessToken: string; // short-lived JWT, sent as `Authorization: Bearer ...`
  expiresIn: number; // seconds
  refreshToken: string; // single use: exchange at /auth/refresh for a new pair
}

const UNIQUE_VIOLATION = '23505'; // Postgres error code

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userRows: Repository<UserEntity>,
    private readonly users: UsersRepository,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register(input: Registration): Promise<SessionDto> {
    const { email, password, displayName, dateOfBirth, country, rulesVersion } =
      input;

    // Checked first so nothing about an under-18 user, not even the email, is stored.
    if (ageOn(dateOfBirth, new Date()) < MINIMUM_AGE) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        ErrorCode.UNDER_18,
        `You must be at least ${MINIMUM_AGE}`,
      );
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.WEAK_PASSWORD,
        `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
    }
    const passwordHash = await this.passwordHasher.hash(password);

    let userId: string;
    try {
      // A single INSERT, so no transaction. Dating settings are created on first use.
      const user = await this.userRows.save(
        this.userRows.create({
          email,
          passwordHash,
          displayName,
          dateOfBirth,
          country,
          rulesAcceptedAt: new Date(), // set by the server, never by the client
          rulesVersion,
        }),
      );
      userId = user.id;
    } catch (error) {
      // Rely on the unique index rather than a lookup first: two concurrent sign-ups
      // would both pass a lookup.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new AppException(
          HttpStatus.CONFLICT,
          ErrorCode.EMAIL_TAKEN,
          'An account with this email already exists.',
        );
      }
      throw error;
    }
    return this.tokens.issue(userId, { method: 'password' });
  }

  // Unknown email and wrong password produce the same 401.
  async login({ email, password }: Credentials): Promise<SessionDto> {
    const found = await this.users.findCredentials(email);
    // Always verify, even with no account (verify() falls back to a dummy hash), so
    // response timing doesn't reveal which emails are registered.
    const valid = await this.passwordHasher.verify(
      password,
      found?.passwordHash,
    );
    if (!valid || !found) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        ErrorCode.UNAUTHORIZED,
        'Email or password is incorrect.',
      );
    }
    // Upgrade the hash while the plaintext is available.
    if (
      found.passwordHash &&
      this.passwordHasher.needsRehash(found.passwordHash)
    ) {
      await this.users.updatePasswordHash(
        found.user.id,
        await this.passwordHasher.hash(password),
      );
    }
    return this.tokens.issue(found.user.id, { method: 'password' });
  }

  // Reusing a refresh token revokes its whole family: a copy exists somewhere, so
  // every session from that sign-in has to log in again.
  refresh(refreshToken: string): Promise<SessionDto> {
    return this.tokens.refresh(refreshToken);
  }
}
