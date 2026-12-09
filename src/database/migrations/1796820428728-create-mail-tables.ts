import { Table, type MigrationInterface, type QueryRunner } from 'typeorm';

export class CreateMailTables1796820428728 implements MigrationInterface {
  name = 'CreateMailTables1796820428728';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({
      name: 'mailboxes',
      columns: [
        {
          name: 'id', type: 'bigint', isPrimary: true, primaryKeyConstraintName: 'mailboxes_pkey',
          isGenerated: true, generationStrategy: 'identity', generatedIdentity: 'ALWAYS',
        },
        { name: 'email', type: 'text' },
      ],
      uniques: [{ name: 'mailboxes_email_key', columnNames: ['email'] }],
    }));

    await queryRunner.createTable(new Table({
      name: 'inbound_emails',
      columns: [
        {
          name: 'id', type: 'bigint', isPrimary: true, primaryKeyConstraintName: 'inbound_emails_pkey',
          isGenerated: true, generationStrategy: 'identity', generatedIdentity: 'ALWAYS',
        },
        { name: 'mailbox_id', type: 'bigint' },
        { name: 'source', type: 'bytea', isNullable: true },
        { name: 'stored_at', type: 'timestamptz', default: 'now()' },
        { name: 'processed_at', type: 'timestamptz', isNullable: true },
        { name: 'result', type: 'jsonb', isNullable: true },
      ],
      foreignKeys: [{
        name: 'inbound_emails_mailbox_id_fkey',
        columnNames: ['mailbox_id'],
        referencedTableName: 'mailboxes',
        referencedColumnNames: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      }],
    }));
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable('inbound_emails');
    await queryRunner.dropTable('mailboxes');
  }
}
