import { Module } from '@nestjs/common';
import { PhotosModule } from '../photos/photos.module.js';
import { MatchesController } from './matches.controller.js';
import { MatchesRepository } from './matches.repository.js';
import { MatchesService } from './matches.service.js';

// Matches are created in Discover's like(), in the same transaction as the like and
// under the pair lock.
@Module({
  imports: [PhotosModule],
  controllers: [MatchesController],
  providers: [MatchesService, MatchesRepository],
})
export class MatchesModule {}
