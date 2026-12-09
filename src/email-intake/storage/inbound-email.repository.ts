import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import { IntakeConfig } from '../intake-config.js';

interface PendingEmail {
  id: string;
  uid: string;
  source: Buffer | null;
}

@Injectable()
export class InboundEmailRepository implements OnApplicationShutdown {
  private pool?: Pool;

  constructor(private readonly config: IntakeConfig) {}

  async initialize(): Promise<void> {
    await this.database.query(`
      CREATE TABLE IF NOT EXISTS inbound_emails (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        mailbox text NOT NULL,
        uid_validity bigint NOT NULL,
        uid bigint NOT NULL,
        source bytea,
        stored_at timestamptz NOT NULL DEFAULT now(),
        processed_at timestamptz,
        result jsonb,
        UNIQUE (mailbox, uid_validity, uid)
      )
    `);
  }

  async findStoredUids(mailbox: string, uidValidity: string): Promise<Set<number>> {
    const { rows } = await this.database.query<{ uid: string }>(
      'SELECT uid FROM inbound_emails WHERE mailbox = $1 AND uid_validity = $2',
      [mailbox, uidValidity],
    );
    return new Set(rows.map(({ uid }) => Number(uid)));
  }

  async save(mailbox: string, uidValidity: string, uid: number, source: Buffer | null): Promise<void> {
    await this.database.query(
      `INSERT INTO inbound_emails (mailbox, uid_validity, uid, source)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (mailbox, uid_validity, uid) DO NOTHING`,
      [mailbox, uidValidity, uid, source],
    );
  }

  async findPending(): Promise<PendingEmail[]> {
    const { rows } = await this.database.query<PendingEmail>(`
      SELECT id, uid, source FROM inbound_emails
      WHERE processed_at IS NULL
      ORDER BY id
      LIMIT 20
    `);
    return rows;
  }

  async complete(id: string, result: object): Promise<void> {
    await this.database.query(
      'UPDATE inbound_emails SET result = $2, processed_at = now() WHERE id = $1 AND processed_at IS NULL',
      [id, result],
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool?.end();
  }

  private get database(): Pool {
    this.pool ??= new Pool({
      connectionString: this.config.getDatabaseUrl(),
      connectionTimeoutMillis: 5_000,
    });
    return this.pool;
  }
}
