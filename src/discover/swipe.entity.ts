import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { UserEntity } from '../users/user.entity.js';

// 'save' moves the person out of the feed into the viewer's private Saved list.
export const DECISIONS = ['like', 'pass', 'save'] as const;
export type Decision = (typeof DECISIONS)[number];

// The pair is the primary key, so a new decision about the same person (e.g. after a
// pass expires) overwrites the row.
@Entity({ name: 'swipes' })
// The like-back check looks up (target, swiper), the reverse of the primary key.
@Index('swipes_target_swiper', ['targetId', 'swiperId'])
export class SwipeEntity {
  @PrimaryColumn({ name: 'swiper_id', type: 'uuid' })
  swiperId: string;

  @PrimaryColumn({ name: 'target_id', type: 'uuid' })
  targetId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'swiper_id' })
  swiper?: UserEntity;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_id' })
  target?: UserEntity;

  @Column({ type: 'varchar', length: 8 })
  decision: Decision;

  // Reset on every decision; drives the pass cooldown.
  @Column({ name: 'decided_at', type: 'timestamptz' })
  decidedAt: Date;
}
