import type { EndedReason } from './agent-conversation.entity.js';
import type { ConversationRow } from './agents.repository.js';

export type ConversationStatus =
  | 'awaiting_you'
  | 'awaiting_them'
  | 'in_progress'
  | 'intro_suggested'
  | 'ended';

export type IntroState = 'suggested' | 'waiting_for_them' | 'matched';

// Each person's status comes from the shared stage plus their own side, so a skip or
// a dismissal never shows up for the other person.
export function statusOf(row: ConversationRow): ConversationStatus {
  if (row.endedAt) return 'ended';
  switch (row.stage) {
    case 'proposed':
      return row.goAheadAt ? 'awaiting_them' : 'awaiting_you';
    case 'talking':
    case 'judging':
      return 'in_progress';
    case 'intro':
    case 'matched':
      return 'intro_suggested';
    case 'closed':
      return 'ended';
  }
}

export function introOf(row: ConversationRow): {
  state: IntroState;
  suggestedAt: Date;
  requestedAt: Date | null;
  matchId?: string;
} | null {
  if (row.endedAt || !row.introAt) return null;
  if (row.stage === 'matched' && row.matchId) {
    return {
      state: 'matched',
      suggestedAt: row.introAt,
      requestedAt: row.introRequestedAt,
      matchId: row.matchId,
    };
  }
  if (row.stage !== 'intro') return null;
  return {
    state: row.introRequestedAt ? 'waiting_for_them' : 'suggested',
    suggestedAt: row.introAt,
    requestedAt: row.introRequestedAt,
  };
}

export function endedReasonOf(row: ConversationRow): EndedReason | null {
  return statusOf(row) === 'ended' ? (row.endedReason ?? 'closed') : null;
}
