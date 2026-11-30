import { Body, Controller, Delete, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import {
  changePasswordSchema,
  type ChangePassword,
} from './account.schemas.js';
import { AccountService } from './account.service.js';
import type { SessionDto } from './auth.service.js';

// Lives in the auth module rather than users because both actions end sessions and
// need the token service.
@Controller('me')
export class AccountController {
  constructor(private readonly account: AccountService) {}

  @Post('password')
  @HttpCode(200)
  async changePassword(
    @CurrentUser() user: User,
    @Body({ schema: changePasswordSchema }) body: ChangePassword,
  ): Promise<{ session: SessionDto }> {
    return { session: await this.account.changePassword(user.id, body) };
  }

  @Delete()
  @HttpCode(204)
  async deleteAccount(@CurrentUser() user: User): Promise<void> {
    await this.account.deleteAccount(user.id);
  }
}
