import { AgentConversationEntity } from '../agents/agent-conversation.entity.js';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { MatchEntity } from '../matches/match.entity.js';
import { UserEntity } from '../users/user.entity.js';

export const NOTIFICATION_TYPES = [
  'like_received',
  'new_match',
  'agent_proposed',
  'agent_intro',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// A row records the event. Whether it still shows is decided when the list is read,
// so an unliked like or an unmatched match drops out.
@Entity({ name: 'notifications' })
@Index('notifications_user_created', ['userId', 'createdAt'])
// One like_received per actor, so re-liking after an unlike or a retry can't stack
// duplicates.
@Index('notifications_one_like_per_actor', ['userId', 'actorId'], {
  unique: true,
  where: `"type" = 'like_received'`,
})
export class NotificationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: UserEntity;

  @Column({ type: 'varchar', length: 32 })
  type: NotificationType;

  // Stored for every type, but never sent to the client for like_received.
  @Column({ name: 'actor_id', type: 'uuid' })
  actorId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'actor_id' })
  actor?: UserEntity;

  @Column({ name: 'match_id', type: 'uuid', nullable: true })
  matchId: string | null;

  @ManyToOne(() => MatchEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'match_id' })
  match?: MatchEntity;

  @Column({ name: 'agent_conversation_id', type: 'uuid', nullable: true })
  agentConversationId: string | null;

  @ManyToOne(() => AgentConversationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'agent_conversation_id' })
  agentConversation?: AgentConversationEntity;

  @Column({ name: 'read_at', type: 'timestamptz', nullable: true })
  readAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
