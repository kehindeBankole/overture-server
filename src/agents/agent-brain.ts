import type { AgentProfile } from './agent-profile.js';

export interface TranscriptLine {
  from: 'you' | 'other_agent';
  text: string;
}

// Notes an agent keeps for its own person, about the other person.
export interface AgentNotes {
  summary: string;
  whyItCouldWork: string[];
  stillChecking: string[];
}

export interface TurnInput {
  // Only what this agent may share about its person.
  person: AgentProfile;
  transcript: TranscriptLine[];
  messagesLeft: number;
}

export interface TurnOutput {
  message: string;
  notes: AgentNotes;
}

export interface VerdictInput {
  person: AgentProfile & { lookingFor?: string };
  transcript: TranscriptLine[];
}

export interface VerdictOutput extends AgentNotes {
  verdict: 'intro' | 'no_fit';
}

export interface AgentBrain {
  readonly enabled: boolean;
  readonly model: string | null;
  turn(input: TurnInput): Promise<TurnOutput>;
  verdict(input: VerdictInput): Promise<VerdictOutput>;
}

export const AGENT_BRAIN = Symbol('AGENT_BRAIN');
