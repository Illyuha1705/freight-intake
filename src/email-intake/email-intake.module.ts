import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { EmailClassifier } from './classification/email-classifier.js';
import { ShipmentExtractor } from './extraction/shipment-extractor.js';
import { MockEmailSender } from './issues/mock-email-sender.js';
import { QuoteIntakeService } from './quote-intake.service.js';
import { InboundEmailRepository } from './storage/inbound-email.repository.js';
import { EmailIntakeWorker } from './worker/email-intake.worker.js';

@Module({
  imports: [LlmModule, ShipmentsModule],
  providers: [
    InboundEmailRepository,
    EmailClassifier,
    ShipmentExtractor,
    MockEmailSender,
    QuoteIntakeService,
    EmailIntakeWorker,
  ],
})
export class EmailIntakeModule {}
