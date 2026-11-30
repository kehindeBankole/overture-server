import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { ConfigService } from '@nestjs/config';
import { Mailer } from '@nestjs/mail';
import { InjectRepository } from '@nestjs/typeorm';
import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import type { Repository } from 'typeorm';
import { MIN_PASSWORD_LENGTH } from './auth.schemas.js';
import type { SessionDto } from './auth.service.js';
import { AppException } from '../common/errors/app.exception.js';
import { ErrorCode } from '../common/errors/error-code.js';
import type { Env } from '../config/env.schema.js';
import { UserEntity } from '../users/user.entity.js';
import { PasswordResetEntity } from './password-reset.entity.js';

const CODE_TTL_MS = 15 * 60_000;
const TOKEN_TTL_MS = 10 * 60_000; // time to choose a password after verifying
const MAX_ATTEMPTS = 5; // a 6-digit code is only safe if guesses are capped
const RESEND_COOLDOWN_MS = 60_000;

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly secret: string;

  constructor(
    @InjectRepository(PasswordResetEntity)
    private readonly resets: Repository<PasswordResetEntity>,
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    private readonly mailer: Mailer,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
    config: ConfigService<Env, true>,
  ) {
    this.secret = config.get('JWT_SECRET', { infer: true });
  }

  // Returns before looking up the email, so response time doesn't reveal whether an
  // account exists.
  requestCode(email: string): void {
    void this.sendCode(email).catch((error: unknown) =>
      this.logger.error(`Reset code not sent: ${String(error)}`),
    );
  }

  async verifyCode(
    email: string,
    code: string,
  ): Promise<{ resetToken: string }> {
    const reset = await this.findResetByEmail(email);
    if (
      !reset ||
      reset.attempts >= MAX_ATTEMPTS ||
      reset.codeExpiresAt < new Date()
    ) {
      throw invalidCode();
    }
    if (!sameHash(this.hash(code), reset.codeHash)) {
      // Atomic increment, so concurrent guesses can't both count as the first.
      await this.resets.increment({ userId: reset.userId }, 'attempts', 1);
      throw invalidCode();
    }

    const resetToken = randomBytes(32).toString('base64url');
    await this.resets.update(
      { userId: reset.userId },
      {
        attempts: MAX_ATTEMPTS, // the code is single use
        resetTokenHash: this.hash(resetToken),
        resetTokenExpiresAt: new Date(Date.now() + TOKEN_TTL_MS),
      },
    );
    return { resetToken };
  }

  async setPassword(resetToken: string, password: string): Promise<SessionDto> {
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.WEAK_PASSWORD,
        `Use at least ${MIN_PASSWORD_LENGTH} characters.`,
      );
    }
    const reset = await this.resets.findOneBy({
      resetTokenHash: this.hash(resetToken),
    });
    if (!reset?.resetTokenExpiresAt || reset.resetTokenExpiresAt < new Date()) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.INVALID_RESET_TOKEN,
        'This reset has expired. Request a new code.',
      );
    }

    const passwordHash = await this.passwordHasher.hash(password);
    // Deleting the row makes the token single use: a concurrent request with the same
    // token finds nothing to delete.
    const { affected } = await this.resets.delete({
      userId: reset.userId,
      resetTokenHash: reset.resetTokenHash!,
    });
    if (!affected) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        ErrorCode.INVALID_RESET_TOKEN,
        'This reset has expired. Request a new code.',
      );
    }
    await this.users.update({ id: reset.userId }, { passwordHash });
    // Sign out anyone who knew the old password.
    await this.tokens.revokeAll(reset.userId);
    return this.tokens.issue(reset.userId, { method: 'password-reset' });
  }

  private async sendCode(email: string): Promise<void> {
    const user = await this.users.findOne({
      select: { id: true, email: true },
      where: { email },
    });
    if (!user) return;

    const existing = await this.resets.findOneBy({ userId: user.id });
    if (
      existing &&
      Date.now() - existing.createdAt.getTime() < RESEND_COOLDOWN_MS
    ) {
      return; // don't flood the inbox
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    // Replaces any previous code and resets the attempt counter.
    await this.resets.upsert(
      {
        userId: user.id,
        codeHash: this.hash(code),
        codeExpiresAt: new Date(Date.now() + CODE_TTL_MS),
        attempts: 0,
        resetTokenHash: null,
        resetTokenExpiresAt: null,
        createdAt: new Date(),
      },
      ['userId'],
    );
    await this.mailer.send({
      to: user.email, // the stored address, not the typed one
      subject: `${code} is your password reset code`,
      text: [
        `Your password reset code is ${code}.`,
        '',
        'It expires in 15 minutes. If you did not ask to reset your password, ignore this email: your password stays the same.',
      ].join('\n'),
    });
  }

  private async findResetByEmail(
    email: string,
  ): Promise<PasswordResetEntity | null> {
    return this.resets
      .createQueryBuilder('reset')
      .innerJoin(UserEntity, 'user', 'user.id = reset.user_id')
      .where('user.email = :email', { email })
      .getOne();
  }

  // HMAC rather than a plain hash: a SHA-256 of a 6-digit code is reversed by trying
  // all million values.
  private hash(value: string): string {
    return createHmac('sha256', this.secret).update(value).digest('hex');
  }
}

// Constant-time, so timing doesn't leak how much of the code matched.
function sameHash(a: string, b: string): boolean {
  return (
    a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
  );
}

function invalidCode(): AppException {
  // Same answer for wrong, expired, used-up or unknown, so a guesser learns nothing.
  return new AppException(
    HttpStatus.BAD_REQUEST,
    ErrorCode.INVALID_RESET_CODE,
    'That code is incorrect or has expired.',
  );
}
