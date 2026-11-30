import { Controller, Get } from '@nestjs/common';
import { profileOptions } from './profile-options.js';

// Clients build their pickers from this, so adding an option needs no app release.
@Controller('profile-options')
export class ProfileOptionsController {
  @Get()
  options(): ReturnType<typeof profileOptions> {
    return profileOptions();
  }
}
