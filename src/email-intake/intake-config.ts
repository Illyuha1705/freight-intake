import { Injectable } from '@nestjs/common';

@Injectable()
export class IntakeConfig {
  readonly enabled = Boolean(process.env.IMAP_HOST?.trim());

  getMailboxOptions() {
    const port = Number(process.env.IMAP_PORT || 993);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) {
      throw new Error('IMAP_PORT must be a valid TCP port');
    }

    return {
      host: this.require('IMAP_HOST'),
      port,
      secure: process.env.IMAP_SECURE !== 'false',
      doSTARTTLS: false,
      auth: {
        user: this.require('IMAP_USER'),
        pass: this.require('IMAP_PASSWORD'),
      },
    };
  }

  getDatabaseUrl(): string {
    return this.require('DATABASE_URL');
  }

  private require(name: string): string {
    const value = process.env[name];
    if (!value?.trim()) {
      throw new Error(`${name} is required when IMAP intake is enabled`);
    }
    return value;
  }
}
