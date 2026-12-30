import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Mailbox } from './mailbox.entity.js';

@Entity('inbound_emails')
@Index('inbound_emails_thread_idx', ['mailboxId', 'threadId', 'id'], { where: 'thread_id IS NOT NULL' })
export class InboundEmail {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'inbound_emails_pkey',
  })
  id!: string;

  @Column('bigint', { name: 'mailbox_id' })
  mailboxId!: string;

  @Column('text', { name: 'thread_id', nullable: true })
  threadId!: string | null;

  @ManyToOne(() => Mailbox, { nullable: false })
  @JoinColumn({ name: 'mailbox_id', foreignKeyConstraintName: 'inbound_emails_mailbox_id_fkey' })
  mailboxAccount!: Mailbox;

  @Column('bytea', { nullable: true })
  source!: Buffer | null;

  @CreateDateColumn({ name: 'stored_at', type: 'timestamptz' })
  storedAt!: Date;

  @Column('integer', { name: 'attempt_count', default: 0 })
  attemptCount!: number;

  @Column('timestamptz', { name: 'processed_at', nullable: true })
  processedAt!: Date | null;

  @Column('jsonb', { nullable: true })
  result!: object | null;
}
