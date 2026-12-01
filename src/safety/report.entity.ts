import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { MessageEntity } from '../chat/message.entity.js';
import { UserEntity } from '../users/user.entity.js';

export const REPORT_REASONS = [
  'fake_profile',
  'inappropriate_photos',
  'harassment',
  'spam_or_scam',
  'underage',
  'offensive_messages',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_STATUSES = ['open', 'reviewed', 'actioned'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_DETAILS_MAX_LENGTH = 1000;

// Reports are evidence, so they outlive the things they point at: the reporter's
// account (SET NULL) and the reported message (SET NULL, with its text copied).
// The reported person's reports go with their account.
@Entity({ name: 'reports' })
@Index('reports_status_created', ['status', 'createdAt'])
@Index('reports_reported_user', ['reportedId'])
export class ReportEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'reporter_id', type: 'uuid', nullable: true })
  reporterId: string | null;

  @ManyToOne(() => UserEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reporter_id' })
  reporter?: UserEntity;

  @Column({ name: 'reported_id', type: 'uuid' })
  reportedId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reported_id' })
  reported?: UserEntity;

  @Column({ type: 'varchar', length: 32 })
  reason: ReportReason;

  @Column({
    type: 'varchar',
    length: REPORT_DETAILS_MAX_LENGTH,
    nullable: true,
  })
  details: string | null;

  @Column({ name: 'message_id', type: 'uuid', nullable: true })
  messageId: string | null;

  @ManyToOne(() => MessageEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'message_id' })
  message?: MessageEntity;

  // Copied at report time: unmatched chats are purged after 30 days.
  @Column({ name: 'message_text', type: 'text', nullable: true })
  messageText: string | null;

  @Column({ type: 'varchar', length: 16, default: 'open' })
  status: ReportStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
