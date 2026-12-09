import { Module } from '@nestjs/common';
import { EmailClassifier } from './classification/email-classifier.js';
import { EmailIntakeWorker } from './worker/email-intake.worker.js';
import { ImapMailbox } from './mailbox/imap-mailbox.js';
import { IntakeConfig } from './intake-config.js';
import { LlmClient } from './llm/llm-client.js';
import { InboundEmailRepository } from './storage/inbound-email.repository.js';
import { MockLlmClient } from './llm/mock-llm-client.js';
import { QuoteIntakeService } from './quote-intake.service.js';

@Module({
  providers: [
    IntakeConfig,
    InboundEmailRepository,
    ImapMailbox,
    { provide: LlmClient, useClass: MockLlmClient },
    EmailClassifier,
    QuoteIntakeService,
    EmailIntakeWorker,
  ],
})
export class EmailIntakeModule {}
