import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from '../users/user.js';
import { HomeService, type HomeDto } from './home.service.js';

// Returns 403 ONBOARDING_INCOMPLETE until onboarding is done.
@Controller('home')
export class HomeController {
  constructor(private readonly home: HomeService) {}

  @Get()
  get(@CurrentUser() user: User): Promise<HomeDto> {
    return this.home.home(user.id);
  }
}
