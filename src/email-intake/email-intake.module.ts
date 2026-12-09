import { Module } from '@nestjs/common';
import { EmailsModule } from '../emails/emails.module.js';
import { LlmModule } from '../llm/llm.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { EmailClassifier } from './classification/email-classifier.js';
import { ShipmentExtractor } from './extraction/shipment-extractor.js';
import { QuoteIntakeService } from './quote-intake.service.js';
import { InboundEmailRepository } from './storage/inbound-email.repository.js';
import { EmailIntakeWorker } from './worker/email-intake.worker.js';

@Module({
  imports: [EmailsModule, LlmModule, ShipmentsModule],
  providers: [
    InboundEmailRepository,
    EmailClassifier,
    ShipmentExtractor,
    QuoteIntakeService,
    EmailIntakeWorker,
  ],
})
export class EmailIntakeModule {}
