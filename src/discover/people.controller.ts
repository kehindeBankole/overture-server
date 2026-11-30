import { Controller, Get, Param } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { PersonProfileDto } from '../users/person-card.js';
import type { User } from '../users/user.js';
import { DiscoverService } from './discover.service.js';

const userIdSchema = z.uuid({ error: 'Invalid user id.' });

@Controller('people')
export class PeopleController {
  constructor(private readonly discover: DiscoverService) {}

  @Get(':userId')
  person(
    @CurrentUser() user: User,
    @Param('userId', { schema: userIdSchema }) userId: string,
  ): Promise<PersonProfileDto> {
    return this.discover.person(user.id, userId);
  }
}
