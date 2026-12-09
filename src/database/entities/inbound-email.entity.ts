import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Mailbox } from './mailbox.entity.js';

@Entity('inbound_emails')
export class InboundEmail {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'inbound_emails_pkey',
  })
  id!: string;

  @Column('bigint', { name: 'mailbox_id' })
  mailboxId!: string;

  @ManyToOne(() => Mailbox, { nullable: false })
  @JoinColumn({ name: 'mailbox_id', foreignKeyConstraintName: 'inbound_emails_mailbox_id_fkey' })
  mailboxAccount!: Mailbox;

  @Column('bytea', { nullable: true })
  source!: Buffer | null;

  @CreateDateColumn({ name: 'stored_at', type: 'timestamptz' })
  storedAt!: Date;

  @Column('timestamptz', { name: 'processed_at', nullable: true })
  processedAt!: Date | null;

  @Column('jsonb', { nullable: true })
  result!: object | null;
}
