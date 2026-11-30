import { Controller, Delete, Get, HttpCode, Param } from '@nestjs/common';
import { z } from 'zod';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import type { MatchesDto } from './matches.dto.js';
import { MatchesService } from './matches.service.js';

const matchIdSchema = z.uuid({ error: 'Invalid match id.' });

@Controller('matches')
export class MatchesController {
  constructor(private readonly matches: MatchesService) {}

  @Get()
  list(@CurrentUser() user: User): Promise<MatchesDto> {
    return this.matches.list(user.id);
  }

  @Delete(':matchId')
  @HttpCode(204)
  async unmatch(
    @CurrentUser() user: User,
    @Param('matchId', { schema: matchIdSchema }) matchId: string,
  ): Promise<void> {
    await this.matches.unmatch(user.id, matchId);
  }
}
