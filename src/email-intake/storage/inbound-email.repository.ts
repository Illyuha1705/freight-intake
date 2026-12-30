import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { InboundEmail } from '../../database/entities/inbound-email.entity.js';
import type { QuoteProcessingResult } from '../../shipments/quote-processing.service.js';

export type PendingEmail = Pick<InboundEmail, 'id' | 'mailboxId' | 'threadId' | 'source'>;

@Injectable()
export class InboundEmailRepository {
  constructor(private readonly database: DataSource) {}

  findPending(): Promise<PendingEmail[]> {
    // A reply must wait for any earlier message in its thread, including a failed attempt.
    return this.database.query<PendingEmail[]>(`
      SELECT e.id, e.mailbox_id AS "mailboxId", e.thread_id AS "threadId", e.source
      FROM inbound_emails e
      WHERE e.processed_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM inbound_emails earlier
          WHERE earlier.mailbox_id = e.mailbox_id AND earlier.thread_id = e.thread_id
            AND earlier.id < e.id AND earlier.processed_at IS NULL
        )
      ORDER BY e.id
      LIMIT 20
    `);
  }

  // Count before calling the provider so a restart cannot reset the retry budget.
  async startAttempt(id: string, limit: number): Promise<number | undefined> {
    const [rows] = await this.database.query<[{ attempt: number }[], number]>(`
      UPDATE inbound_emails
      SET attempt_count = attempt_count + 1
      WHERE id = $1 AND processed_at IS NULL AND attempt_count < $2
      RETURNING attempt_count AS attempt
    `, [id, limit]);
    return rows[0]?.attempt;
  }

  async findPreviousQuote({ id, mailboxId, threadId }: PendingEmail): Promise<QuoteProcessingResult | undefined> {
    if (!threadId?.trim()) {
      return undefined;
    }

    // Check the status only after picking the latest quote. A closed quote supersedes an earlier draft.
    const [previous] = await this.database.query<{ result: QuoteProcessingResult }[]>(`
      SELECT result FROM inbound_emails
      WHERE mailbox_id = $1 AND thread_id = $2 AND id < $3
        AND processed_at IS NOT NULL AND result->>'intent' = 'quote_request'
      ORDER BY id DESC
      LIMIT 1
    `, [mailboxId, threadId, id]);
    return previous?.result;
  }

  async complete(id: string, result: object): Promise<void> {
    await this.database.query(`
      UPDATE inbound_emails
      SET result = $2, processed_at = now()
      WHERE id = $1 AND processed_at IS NULL
    `, [id, result]);
  }
}
