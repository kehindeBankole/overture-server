import type { PersonCardDto, PersonProfileDto } from '../users/person-card.js';

export interface DiscoverFeedDto {
  // Full profiles, so opening a card needs no second request.
  cards: PersonProfileDto[];
  // How many people a pass reset would bring back.
  passedCount: number;
}

export type LikeResultDto =
  { matched: false } | { matched: true; matchId: string };

export interface SavedPersonDto {
  savedAt: Date; // ISO 8601 in JSON
  person: PersonCardDto;
}

export interface SavedListDto {
  // The list is never paged, so saved.length is the current count.
  limit: number;
  saved: SavedPersonDto[];
}

export interface LikeSentDto {
  likedAt: Date; // ISO 8601 in JSON
  person: PersonCardDto;
}

export interface LikesSentDto {
  // Across all pages.
  total: number;
  likes: LikeSentDto[];
  // Pass as ?before= for the next page; null when there are no more.
  nextCursor: string | null;
}
