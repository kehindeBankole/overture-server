import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { User } from '../users/user.js';
import type { BlockedListDto, ReportReasonsDto } from './safety.dto.js';
import { reportSchema, type ReportBody } from './safety.schemas.js';
import { SafetyService } from './safety.service.js';

const userIdSchema = z.uuid({ error: 'Invalid user id.' });

@Controller()
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Post('people/:userId/block')
  @HttpCode(204)
  block(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<void> {
    return this.safety.block(user.id, userId);
  }

  @Delete('people/:userId/block')
  @HttpCode(204)
  unblock(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<void> {
    return this.safety.unblock(user.id, userId);
  }

  @Post('people/:userId/report')
  @HttpCode(204)
  report(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
    @Body({ schema: reportSchema }) body: ReportBody,
  ): Promise<void> {
    return this.safety.report(user.id, userId, body);
  }

  @Get('me/blocked')
  blocked(@CurrentUser() user: User): Promise<BlockedListDto> {
    return this.safety.blocked(user.id);
  }

  @Get('report-reasons')
  reportReasons(): ReportReasonsDto {
    return this.safety.reportReasons();
  }
}
