import { fileURLToPath } from 'node:url';
import type { DataSourceOptions } from 'typeorm';
import { InboundEmail } from './entities/inbound-email.entity.js';
import { Mailbox } from './entities/mailbox.entity.js';

export function databaseOptions(url: string | undefined): DataSourceOptions {
  return {
    type: 'postgres',
    url,
    entities: [Mailbox, InboundEmail],
    migrations: [fileURLToPath(new URL('./migrations/*.js', import.meta.url))],
    synchronize: false,
    connectTimeoutMS: 5_000,
  };
}
