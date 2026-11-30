import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { User } from '../users/user.js';
import type { NotificationsPageDto } from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

const pageQuerySchema = z.object({
  before: z.uuid({ error: 'Invalid cursor.' }).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(30),
});
type PageQuery = z.infer<typeof pageQuerySchema>;

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: User,
    @Query({ schema: pageQuerySchema }) query: PageQuery,
  ): Promise<NotificationsPageDto> {
    return this.notifications.list(user.id, query);
  }

  @Post('read')
  @HttpCode(204)
  async markAllRead(@CurrentUser() user: User): Promise<void> {
    await this.notifications.markAllRead(user.id);
  }
}
