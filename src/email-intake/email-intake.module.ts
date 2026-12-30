import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module.js';
import { EmailsModule } from '../emails/emails.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { EmailClassifier } from './classification/email-classifier.js';
import { QuoteIntakeService } from './quote-intake.service.js';
import { InboundEmailRepository } from './storage/inbound-email.repository.js';
import { EmailIntakeWorker } from './worker/email-intake.worker.js';

@Module({
  imports: [EmailsModule, LlmModule, AgentModule],
  providers: [
    InboundEmailRepository,
    EmailClassifier,
    QuoteIntakeService,
    EmailIntakeWorker,
  ],
})
export class EmailIntakeModule {}
