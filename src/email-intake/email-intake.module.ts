import { Module } from '@nestjs/common';
import { EmailClassifier } from './classification/email-classifier.js';
import { EmailIntakeWorker } from './worker/email-intake.worker.js';
import { LlmModule } from './llm/llm.module.js';
import { InboundEmailRepository } from './storage/inbound-email.repository.js';
import { QuoteIntakeService } from './quote-intake.service.js';

@Module({
  imports: [LlmModule],
  providers: [
    InboundEmailRepository,
    EmailClassifier,
    QuoteIntakeService,
    EmailIntakeWorker,
  ],
})
export class EmailIntakeModule {}
