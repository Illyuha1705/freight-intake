import { Injectable, Logger } from '@nestjs/common';
import { ImapFlow } from 'imapflow';
import { IntakeConfig } from '../intake-config.js';
import { InboundEmailRepository } from '../storage/inbound-email.repository.js';

const inbox = 'INBOX';
const maxMessageBytes = 1024 * 1024;

@Injectable()
export class ImapMailbox {
  private readonly logger = new Logger(ImapMailbox.name);

  constructor(
    private readonly config: IntakeConfig,
    private readonly emails: InboundEmailRepository,
  ) {}

  async importNewEmails(): Promise<void> {
    const options = this.config.getMailboxOptions();
    const client = new ImapFlow({
      ...options,
      logger: false,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
    client.on('error', (error) => {
      this.logger.warn({ event: 'imap_connection_error', error: error.name });
    });

    try {
      await client.connect();
      const mailbox = await client.mailboxOpen(inbox, { readOnly: true });
      const mailboxKey = JSON.stringify([options.host, options.port, options.auth.user, inbox]);
      const uidValidity = String(mailbox.uidValidity);
      const uids = await client.search({ all: true }, { uid: true });
      if (uids && uids.length > 0) {
        const storedUids = await this.emails.findStoredUids(mailboxKey, uidValidity);
        for (const uid of uids) {
          if (storedUids.has(uid)) {
            continue;
          }
          const metadata = await client.fetchOne(String(uid), { size: true }, { uid: true });
          if (!metadata || metadata.size === undefined) {
            continue;
          }
          if (metadata.size > maxMessageBytes) {
            await this.emails.save(mailboxKey, uidValidity, uid, null);
            continue;
          }
          const message = await client.fetchOne(String(uid), { source: true }, { uid: true });
          if (message && message.source) {
            await this.emails.save(mailboxKey, uidValidity, uid, message.source);
          }
        }
      }
      await client.logout();
    } finally {
      client.close();
    }
  }
}
