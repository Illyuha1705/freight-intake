import { TableColumn, type MigrationInterface, type QueryRunner } from 'typeorm';

export class AddEmailAttemptCount1798643530000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.addColumn('inbound_emails', new TableColumn({
      name: 'attempt_count', type: 'integer', default: 0,
    }));
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropColumn('inbound_emails', 'attempt_count');
  }
}
