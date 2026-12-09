import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { InboundEmail } from '../../database/entities/inbound-email.entity.js';

type PendingEmail = Pick<InboundEmail, 'id' | 'source'>;

@Injectable()
export class InboundEmailRepository {
  constructor(private readonly database: DataSource) {}

  findPending(): Promise<PendingEmail[]> {
    return this.database.query<PendingEmail[]>(`
      SELECT id, source
      FROM inbound_emails
      WHERE processed_at IS NULL
      ORDER BY id
      LIMIT 20
    `);
  }

  async complete(id: string, result: object): Promise<void> {
    await this.database.query(`
      UPDATE inbound_emails
      SET result = $2, processed_at = now()
      WHERE id = $1 AND processed_at IS NULL
    `, [id, result]);
  }
}
