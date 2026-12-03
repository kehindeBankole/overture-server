import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from '../users/user.entity.js';

export const LOOKING_FOR_MAX = 300;

export const DATING_MODES = ['agent', 'discovery', 'manual'] as const;
export type DatingMode = (typeof DATING_MODES)[number];
export const SHARED_TOPICS = [
  'job',
  'neighbourhood',
  'family_plans',
  'faith',
] as const;
export type SharedTopic = (typeof SHARED_TOPICS)[number];

// Created on the first PATCH, not at sign-up: no row means nothing chosen yet.
@Entity({ name: 'dating_settings' })
// Enforced in Postgres so Agent mode can't exist without consent, whatever the app
// code does (bugs, races, manual SQL).
@Check(
  'agent_mode_requires_opt_in',
  `"mode" IS DISTINCT FROM 'agent' OR "agent_opt_in"`,
)
export class DatingSettingsEntity {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId: string;

  @OneToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: UserEntity;

  /** Null until the user picks a mode. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  mode: DatingMode | null;

  @Column({ name: 'agent_opt_in', type: 'boolean', default: false })
  agentOptIn: boolean;

  @Column({ name: 'agent_consent_at', type: 'timestamptz', nullable: true })
  agentConsentAt: Date | null;

  @Column({
    name: 'agent_consent_version',
    type: 'varchar',
    length: 32,
    nullable: true,
  })
  agentConsentVersion: string | null;

  @Column({
    name: 'shared_topics',
    type: 'varchar',
    length: 32,
    array: true,
    default: '{}',
  })
  sharedTopics: SharedTopic[];

  // In the user's own words, for the AI that ranks their feed. Never shown to others.
  @Column({
    name: 'looking_for',
    type: 'varchar',
    length: LOOKING_FOR_MAX,
    nullable: true,
  })
  lookingFor: string | null;

  // Runtime state of the agent, not a preference: kept out of the settings API.
  @Column({ name: 'agent_paused', type: 'boolean', default: false })
  agentPaused: boolean;

  // When the agent last proposed people, so it proposes at most once a day.
  @Column({ name: 'agent_proposed_at', type: 'timestamptz', nullable: true })
  agentProposedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
