import { Module } from '@nestjs/common';
import { EmailClassifier } from './classification/email-classifier.js';
import { ShipmentExtractor } from './extraction/shipment-extractor.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import { ShipmentValidator } from './issues/shipment-validator.js';
import { LlmModule } from './llm/llm.module.js';
import { InboundEmailRepository } from './storage/inbound-email.repository.js';
import { QuoteIntakeService } from './quote-intake.service.js';
import { EmailIntakeWorker } from './worker/email-intake.worker.js';

@Module({
  imports: [LlmModule],
  providers: [
    InboundEmailRepository,
    EmailClassifier,
    ShipmentExtractor,
    ShipmentValidator,
    IssueHumanizer,
    QuoteIntakeService,
    EmailIntakeWorker,
  ],
})
export class EmailIntakeModule {}
