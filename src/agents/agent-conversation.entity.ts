import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { MatchEntity } from '../matches/match.entity.js';
import { UserEntity } from '../users/user.entity.js';

export const AGENT_STAGES = [
  'proposed', // waiting for both people to say Go ahead
  'talking',
  'judging', // talking is done; each agent gives its verdict
  'intro', // both agents suggested an intro; waiting for both people
  'matched',
  'closed',
] as const;
export type AgentStage = (typeof AGENT_STAGES)[number];

export const SIDES = ['a', 'b'] as const;
export type Side = (typeof SIDES)[number];

export const ENDED_REASONS = [
  'skipped',
  'stopped',
  'taken_over',
  'dismissed',
  'no_fit',
  'expired',
  'mode_changed',
  'blocked',
  // What the other person sees when someone else ended it, so nobody learns they
  // were turned down.
  'closed',
] as const;
export type EndedReason = (typeof ENDED_REASONS)[number];

export const NOTE_MAX_LENGTH = 160;
export const MAX_NOTES = 3;
export const AGENT_MESSAGE_MAX_LENGTH = 600;

// One per pair, ever, so the same two people are never proposed twice. Smaller id is
// side a, the same ordering as matches.
@Entity({ name: 'agent_conversations' })
@Index('agent_conversations_pair', ['userAId', 'userBId'], { unique: true })
@Index('agent_conversations_user_b', ['userBId'])
@Index('agent_conversations_stage', ['stage'])
@Check('agent_conversations_pair_ordered', `"user_a_id" < "user_b_id"`)
export class AgentConversationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_a_id', type: 'uuid' })
  userAId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_a_id' })
  userA?: UserEntity;

  @Column({ name: 'user_b_id', type: 'uuid' })
  userBId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_b_id' })
  userB?: UserEntity;

  @Column({ type: 'varchar', length: 16 })
  stage: AgentStage;

  @CreateDateColumn({ name: 'proposed_at', type: 'timestamptz' })
  proposedAt: Date;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'intro_at', type: 'timestamptz', nullable: true })
  introAt: Date | null;

  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @Column({ name: 'match_id', type: 'uuid', nullable: true })
  matchId: string | null;

  @ManyToOne(() => MatchEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'match_id' })
  match?: MatchEntity;

  @Column({ name: 'next_speaker', type: 'varchar', length: 1, default: 'a' })
  nextSpeaker: Side;

  @Column({ name: 'message_count', type: 'smallint', default: 0 })
  messageCount: number;

  // Set while the worker runs a turn, so two workers can't both take it.
  @Column({ name: 'claimed_at', type: 'timestamptz', nullable: true })
  claimedAt: Date | null;

  @Column({ name: 'failures', type: 'smallint', default: 0 })
  failures: number;

  @Column({ name: 'last_error', type: 'varchar', length: 500, nullable: true })
  lastError: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

// Each person's own view of a conversation: their choices, and what their agent
// thinks. The other person never sees this row.
@Entity({ name: 'agent_conversation_sides' })
@Index('agent_conversation_sides_user', ['userId'])
export class AgentConversationSideEntity {
  @PrimaryColumn({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @ManyToOne(() => AgentConversationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation?: AgentConversationEntity;

  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: UserEntity;

  @Column({ type: 'varchar', length: 1 })
  side: Side;

  @Column({ name: 'go_ahead_at', type: 'timestamptz', nullable: true })
  goAheadAt: Date | null;

  @Column({ name: 'intro_requested_at', type: 'timestamptz', nullable: true })
  introRequestedAt: Date | null;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt: Date | null;

  @Column({ name: 'ended_reason', type: 'varchar', length: 16, nullable: true })
  endedReason: EndedReason | null;

  @Column({ type: 'varchar', length: NOTE_MAX_LENGTH, nullable: true })
  summary: string | null;

  @Column({
    name: 'why_it_could_work',
    type: 'varchar',
    length: NOTE_MAX_LENGTH,
    array: true,
    default: '{}',
  })
  whyItCouldWork: string[];

  @Column({
    name: 'still_checking',
    type: 'varchar',
    length: NOTE_MAX_LENGTH,
    array: true,
    default: '{}',
  })
  stillChecking: string[];

  // Labels of what this person's agent was allowed to tell the other agent.
  @Column({
    type: 'varchar',
    length: 80,
    array: true,
    default: '{}',
  })
  shared: string[];

  @Column({ type: 'varchar', length: 8, nullable: true })
  verdict: 'intro' | 'no_fit' | null;
}

@Entity({ name: 'agent_messages' })
@Index('agent_messages_conversation', ['conversationId', 'createdAt'])
export class AgentMessageEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'conversation_id', type: 'uuid' })
  conversationId: string;

  @ManyToOne(() => AgentConversationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'conversation_id' })
  conversation?: AgentConversationEntity;

  @Column({ type: 'varchar', length: 1 })
  side: Side;

  @Column({ type: 'varchar', length: AGENT_MESSAGE_MAX_LENGTH })
  text: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
