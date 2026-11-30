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

export const MESSAGE_MAX_LENGTH = 1000;

// Messages are written by people only; no agent code path creates them.
@Entity({ name: 'messages' })
// History and the latest-message lookup read a conversation newest first.
@Index('messages_match_created', ['matchId', 'createdAt'])
// Makes a retried send with the same clientMessageId a no-op instead of a duplicate.
@Index('messages_sender_client_id', ['senderId', 'clientMessageId'], {
  unique: true,
})
export class MessageEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'match_id', type: 'uuid' })
  matchId: string;

  @ManyToOne(() => MatchEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'match_id' })
  match?: MatchEntity;

  @Column({ name: 'sender_id', type: 'uuid' })
  senderId: string;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'sender_id' })
  sender?: UserEntity;

  @Column({ name: 'client_message_id', type: 'uuid' })
  clientMessageId: string;

  @Column({ type: 'varchar', length: MESSAGE_MAX_LENGTH })
  body: string;

  // SET NULL: if the original is deleted, the reply stays and shows no quote.
  @Column({ name: 'reply_to_message_id', type: 'uuid', nullable: true })
  replyToMessageId: string | null;

  @ManyToOne(() => MessageEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reply_to_message_id' })
  replyTo?: MessageEntity;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
