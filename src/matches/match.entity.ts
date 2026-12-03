import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { UserEntity } from '../users/user.entity.js';

export const MATCH_SOURCES = ['discover', 'agent_intro'] as const;
export type MatchSource = (typeof MATCH_SOURCES)[number];

// One row per pair, smaller id first, so the unique index rejects a duplicate in
// either direction.
@Entity({ name: 'matches' })
@Index('matches_pair', ['userAId', 'userBId'], { unique: true })
@Index('matches_user_b', ['userBId']) // a user's matches are looked up by either column
@Check('matches_pair_ordered', `"user_a_id" < "user_b_id"`)
export class MatchEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_a_id', type: 'uuid' })
  userAId: string;

  @Column({ name: 'user_b_id', type: 'uuid' })
  userBId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_a_id' })
  userA?: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_b_id' })
  userB?: UserEntity;

  @Column({ type: 'varchar', length: 16 })
  source: MatchSource;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  // Unmatched rows are kept hidden for 30 days so a report can still be reviewed,
  // then a daily job deletes them.
  @Column({ name: 'unmatched_at', type: 'timestamptz', nullable: true })
  unmatchedAt: Date | null;

  @Column({ name: 'unmatched_by', type: 'uuid', nullable: true })
  unmatchedBy: string | null;

  // Messages from the other person after this point are unread.
  @Column({ name: 'user_a_read_at', type: 'timestamptz', nullable: true })
  userAReadAt: Date | null;

  @Column({ name: 'user_b_read_at', type: 'timestamptz', nullable: true })
  userBReadAt: Date | null;
}
