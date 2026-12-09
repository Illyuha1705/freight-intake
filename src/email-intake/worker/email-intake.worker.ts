import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { IntakeConfig } from '../intake-config.js';
import { ImapMailbox } from '../mailbox/imap-mailbox.js';
import { QuoteIntakeService } from '../quote-intake.service.js';
import { InboundEmailRepository } from '../storage/inbound-email.repository.js';

const pollIntervalMs = 30_000;

@Injectable()
export class EmailIntakeWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmailIntakeWorker.name);
  private timer?: NodeJS.Timeout;
  private activePoll?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly config: IntakeConfig,
    private readonly mailbox: ImapMailbox,
    private readonly intake: QuoteIntakeService,
    private readonly emails: InboundEmailRepository,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.enabled) {
      this.config.getMailboxOptions();
      await this.emails.initialize();
      this.logger.log({ event: 'mail_intake_started', pollIntervalMs });
      this.activePoll = this.poll();
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.timer);
    await this.activePoll;
  }

  async runOnce(): Promise<void> {
    try {
      await this.mailbox.importNewEmails();
    } catch (error) {
      this.logger.error({ event: 'mailbox_poll_failed', error: this.errorName(error) });
    }

    for (const email of await this.emails.findPending()) {
      if (this.stopping) {
        break;
      }
      try {
        const result = await this.intake.process(email.source);
        await this.emails.complete(email.id, result);
        this.logger.log({ event: 'mail_intake_result', emailId: email.id, uid: email.uid, ...result });
      } catch (error) {
        this.logger.error({ event: 'mail_intake_failed', emailId: email.id, uid: email.uid, error: this.errorName(error) });
      }
    }
  }

  private async poll(): Promise<void> {
    try {
      await this.runOnce();
    } catch (error) {
      this.logger.error({ event: 'mail_intake_poll_failed', error: this.errorName(error) });
    } finally {
      if (!this.stopping) {
        this.timer = setTimeout(() => {
          this.activePoll = this.poll();
        }, pollIntervalMs).unref();
      }
    }
  }

  private errorName(error: unknown): string {
    return error instanceof Error ? error.name : 'UnknownError';
  }
}
