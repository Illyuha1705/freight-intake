import { Module } from '@nestjs/common';
import { LlmModule } from '../llm/llm.module.js';
import { ShipmentsModule } from '../shipments/shipments.module.js';
import { FreightIntakeAgent } from './freight-intake.agent.js';

@Module({
  imports: [LlmModule, ShipmentsModule],
  providers: [FreightIntakeAgent],
  exports: [FreightIntakeAgent],
})
export class AgentModule {}
