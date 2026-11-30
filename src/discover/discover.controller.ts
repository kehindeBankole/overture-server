import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { User } from '../users/user.js';
import type {
  DiscoverFeedDto,
  LikeResultDto,
  LikesSentDto,
  SavedListDto,
} from './discover.dto.js';
import { DiscoverService } from './discover.service.js';

// A malformed id is rejected with 400 before any SQL runs.
const userIdSchema = z.uuid({ error: 'Invalid user id.' });
const pageQuerySchema = z.object({
  before: z.uuid({ error: 'Invalid cursor.' }).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
type PageQuery = z.infer<typeof pageQuerySchema>;

@Controller('discover')
export class DiscoverController {
  constructor(private readonly discover: DiscoverService) {}

  @Get()
  feed(@CurrentUser() user: User): Promise<DiscoverFeedDto> {
    return this.discover.feed(user.id);
  }

  @Post('passes/reset')
  @HttpCode(200)
  resetPasses(@CurrentUser() user: User): Promise<DiscoverFeedDto> {
    return this.discover.resetPasses(user.id);
  }

  @Get('likes')
  likesSent(
    @CurrentUser() user: User,
    @Query({ schema: pageQuerySchema }) query: PageQuery,
  ): Promise<LikesSentDto> {
    return this.discover.likesSent(user.id, query);
  }

  // 409 ALREADY_MATCHED once the like has become a match.
  @Delete(':userId/like')
  @HttpCode(204)
  async unlike(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<void> {
    await this.discover.unlike(user.id, userId);
  }

  @Get('saved')
  saved(@CurrentUser() user: User): Promise<SavedListDto> {
    return this.discover.saved(user.id);
  }

  @Post(':userId/save')
  @HttpCode(200)
  async save(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<{ ok: true }> {
    await this.discover.save(user.id, userId);
    return { ok: true };
  }

  @Delete(':userId/save')
  @HttpCode(204)
  async unsave(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<void> {
    await this.discover.unsave(user.id, userId);
  }

  // 200, not 201: repeating a like creates nothing new.
  @Post(':userId/like')
  @HttpCode(200)
  like(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<LikeResultDto> {
    return this.discover.like(user.id, userId);
  }

  @Post(':userId/pass')
  @HttpCode(200)
  async pass(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<{ ok: true }> {
    await this.discover.pass(user.id, userId);
    return { ok: true };
  }
}
