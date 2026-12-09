import { Module } from '@nestjs/common';
import { AiSdkLlmClient } from './ai-sdk-llm-client.js';
import { LlmClient } from './llm-client.js';
import { LlmConfig } from './llm-config.js';

@Module({
  providers: [LlmConfig, { provide: LlmClient, useClass: AiSdkLlmClient }],
  exports: [LlmClient],
})
export class LlmModule {}
