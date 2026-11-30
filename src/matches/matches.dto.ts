import type { PersonCardDto } from '../users/person-card.js';
import type { MatchSource } from './match.entity.js';

export interface MatchDto {
  matchId: string;
  source: MatchSource;
  matchedAt: Date;
  person: PersonCardDto;
}

export interface MatchesDto {
  matches: MatchDto[];
}
