import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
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
    private readonly database: DataSource,
    private readonly intake: QuoteIntakeService,
    private readonly emails: InboundEmailRepository,
  ) {}

  onApplicationBootstrap(): void {
    if (this.database.isInitialized) {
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
    for (const email of await this.emails.findPending()) {
      if (this.stopping) {
        break;
      }
      try {
        this.logger.log({ event: 'mail_intake_attempt', emailId: email.id });
        const result = await this.intake.process(email.source, email.id);
        await this.emails.complete(email.id, result);
        this.logger.log({
          event: 'mail_intake_result',
          emailId: email.id,
          intent: 'intent' in result ? result.intent : undefined,
          status: 'status' in result ? result.status : undefined,
          skipped: 'skipped' in result ? result.skipped : undefined,
          summary: result.summary,
        });
      } catch (error) {
        this.logger.error({ event: 'mail_intake_failed', emailId: email.id, error: this.errorName(error) });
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
