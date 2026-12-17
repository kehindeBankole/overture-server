import type { PersonProfileDto } from '../users/person-card.js';
import type { EndedReason } from './agent-conversation.entity.js';
import type { ConversationStatus, IntroState } from './agent-view.js';

export type AgentStatus = 'off' | 'active' | 'paused';

export interface AgentStatusDto {
  status: AgentStatus;
  // Talking, or waiting for the other person after your Go ahead. At most 3.
  activeConversations: number;
  awaitingYou: number;
  suggestedIntros: number;
  knows: {
    aboutYou: {
      profileComplete: boolean;
      promptAnswers: number;
      lookingFor: boolean;
    };
    whatYouWant: string | null;
    boundaries: number;
  };
}

export interface AgentPersonDto {
  userId: string;
  firstName: string;
  age: number;
  area: string | null;
  photoUrl: string | null;
}

export interface AgentConversationDto {
  id: string;
  person: AgentPersonDto;
  status: ConversationStatus;
  summary: string | null;
  messageCount: number;
  updatedAt: Date;
  // When you said Go ahead; never the other person's.
  goAheadAt: Date | null;
  intro: {
    state: IntroState;
    suggestedAt: Date;
    requestedAt: Date | null;
    matchId?: string;
  } | null;
}

export interface AgentConversationDetailDto extends AgentConversationDto {
  startedAt: Date | null;
  endedReason: EndedReason | null;
  whyItCouldWork: string[];
  stillChecking: string[];
  // What your agent told the other agent about you.
  shared: string[];
}

export interface AgentMessageDto {
  id: string;
  from: 'your_agent' | 'their_agent';
  text: string;
  createdAt: Date;
}

export type IntroResultDto =
  { matched: false } | { matched: true; matchId: string };

export interface TakeOverDto {
  card: PersonProfileDto;
}
