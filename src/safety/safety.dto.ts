import type { PersonCardDto } from '../users/person-card.js';

export interface BlockedPersonDto {
  person: PersonCardDto;
  blockedAt: Date;
}

export interface BlockedListDto {
  blocked: BlockedPersonDto[];
}

export interface ReportReasonsDto {
  reasons: { key: string; label: string }[];
}
