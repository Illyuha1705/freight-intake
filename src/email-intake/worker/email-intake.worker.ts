import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { permanentLlmFailure } from '../../llm/llm-errors.js';
import { QuoteIntakeService } from '../quote-intake.service.js';
import { InboundEmailRepository, type PendingEmail } from '../storage/inbound-email.repository.js';

const pollIntervalMs = 30_000;
const maxAttempts = 3;
const failureSummaries = {
  model_refusal: 'The model declined to process this email. Manual review is required.',
  provider_error: 'The provider rejected the request. Check the configuration before replaying the email.',
  attempt_limit: 'Email processing reached the attempt limit. Manual review is required.',
};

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
      this.logger.log({ event: 'mail_intake_started', pollIntervalMs, maxAttempts });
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
        await this.processEmail(email);
      } catch (error) {
        this.logger.error({ event: 'mail_intake_storage_failed', emailId: email.id, error: this.errorName(error) });
      }
    }
  }

  private async processEmail(email: PendingEmail): Promise<void> {
    const emailId = email.id;
    const attempt = await this.emails.startAttempt(emailId, maxAttempts);
    if (attempt === undefined) {
      // The last attempt may have been interrupted before it could save the result.
      await this.fail(emailId, maxAttempts, 'attempt_limit');
      return;
    }

    this.logger.log({ event: 'mail_intake_attempt', emailId, attempt });
    let result;
    try {
      const previousQuote = await this.emails.findPreviousQuote(email);
      result = await this.intake.process(email.source, emailId, previousQuote);
    } catch (error) {
      const reason = permanentLlmFailure(error);
      if (reason || attempt >= maxAttempts) {
        await this.fail(emailId, attempt, reason ?? 'attempt_limit', this.errorName(error));
      } else {
        this.logger.warn({ event: 'mail_intake_retry', emailId, attempt, error: this.errorName(error) });
      }
      return;
    }
    await this.emails.complete(emailId, result);
    this.logger.log({
      event: 'mail_intake_result',
      emailId,
      attempt,
      intent: 'intent' in result ? result.intent : undefined,
      status: 'status' in result ? result.status : undefined,
      skipped: 'skipped' in result ? result.skipped : undefined,
      summary: result.summary,
    });
  }

  private async fail(emailId: string, attempt: number, reason: keyof typeof failureSummaries, error?: string) {
    const result = { status: 'failed', reason, summary: failureSummaries[reason] };
    await this.emails.complete(emailId, result);
    this.logger.error({ event: 'mail_intake_failed', emailId, attempt, error, ...result });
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
