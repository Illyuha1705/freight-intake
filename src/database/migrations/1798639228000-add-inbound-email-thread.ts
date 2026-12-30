import { TableColumn, TableIndex, type MigrationInterface, type QueryRunner } from 'typeorm';

export class AddInboundEmailThread1798639228000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('inbound_emails', new TableColumn({
      name: 'thread_id', type: 'text', isNullable: true,
    }));
    await queryRunner.createIndex('inbound_emails', new TableIndex({
      name: 'inbound_emails_thread_idx',
      columnNames: ['mailbox_id', 'thread_id', 'id'],
      where: 'thread_id IS NOT NULL',
    }));
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropIndex('inbound_emails', 'inbound_emails_thread_idx');
    await queryRunner.dropColumn('inbound_emails', 'thread_id');
  }
}
