import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import { QuoteProcessingService } from './quote-processing.service.js';
import { ShipmentValidator } from './shipment-validator.js';

@Module({
  imports: [LlmModule],
  providers: [ShipmentValidator, IssueHumanizer, QuoteProcessingService],
  exports: [QuoteProcessingService],
})
export class ShipmentsModule {}
