import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '@nestjs/authentication';
import {
  credentialsSchema,
  refreshSchema,
  registerSchema,
  type Credentials,
  type RefreshBody,
  type Registration,
} from './auth.schemas.js';
import { AuthService, type SessionDto } from './auth.service.js';
import {
  requestCodeSchema,
  setPasswordSchema,
  verifyCodeSchema,
  type RequestCode,
  type SetPassword,
  type VerifyCode,
} from './password-reset.schemas.js';
import { PasswordResetService } from './password-reset.service.js';

@Public()
// Throttled per IP: these routes can be used to guess passwords or reset codes, or to
// flood someone's inbox.
@UseGuards(ThrottlerGuard)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly resets: PasswordResetService,
  ) {}

  @Post('register')
  async register(
    @Body({ schema: registerSchema }) body: Registration,
  ): Promise<{ session: SessionDto; isNewUser: true }> {
    return { session: await this.auth.register(body), isNewUser: true };
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: credentialsSchema }) body: Credentials,
  ): Promise<{ session: SessionDto; isNewUser: false }> {
    return { session: await this.auth.login(body), isNewUser: false };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body({ schema: refreshSchema }) body: RefreshBody,
  ): Promise<{ session: SessionDto }> {
    return { session: await this.auth.refresh(body.refreshToken) };
  }

  @Post('password-reset/request-code')
  @HttpCode(200)
  requestCode(@Body({ schema: requestCodeSchema }) body: RequestCode): {
    ok: true;
  } {
    this.resets.requestCode(body.email);
    return { ok: true }; // same answer whether or not the account exists
  }

  @Post('password-reset/verify-code')
  @HttpCode(200)
  verifyCode(
    @Body({ schema: verifyCodeSchema }) body: VerifyCode,
  ): Promise<{ resetToken: string }> {
    return this.resets.verifyCode(body.email, body.code);
  }

  @Post('password-reset/set-password')
  @HttpCode(200)
  async setPassword(
    @Body({ schema: setPasswordSchema }) body: SetPassword,
  ): Promise<{ session: SessionDto; isNewUser: false }> {
    const session = await this.resets.setPassword(
      body.resetToken,
      body.password,
    );
    return { session, isNewUser: false };
  }
}
