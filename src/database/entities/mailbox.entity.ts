import { Column, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity('mailboxes')
@Unique('mailboxes_email_key', ['email'])
export class Mailbox {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
    primaryKeyConstraintName: 'mailboxes_pkey',
  })
  id!: string;

  @Column('text')
  email!: string;
}
