import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../users/user.entity.js';

export const MAX_REASONS = 3;
export const REASON_MAX_LENGTH = 160;

// The AI's order for one viewer's feed. Eligibility is still checked when the feed is
// read, so a stale row can never show someone the rules now exclude.
@Entity({ name: 'recommendations' })
// For the cascade when a candidate's account is deleted.
@Index('recommendations_candidate', ['candidateId'])
export class RecommendationEntity {
  @PrimaryColumn({ name: 'viewer_id', type: 'uuid' })
  viewerId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'viewer_id' })
  viewer?: UserEntity;

  @PrimaryColumn({ name: 'candidate_id', type: 'uuid' })
  candidateId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'candidate_id' })
  candidate?: UserEntity;

  // 0 is the best fit.
  @Column({ type: 'smallint' })
  rank: number;

  @Column({
    type: 'varchar',
    length: REASON_MAX_LENGTH,
    array: true,
    default: '{}',
  })
  reasons: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
