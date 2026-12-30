import { Module } from '@nestjs/common';
import { AiSdkLlmClient } from './ai-sdk-llm-client.js';
import { LanguageModelProvider } from './language-model.provider.js';
import { LlmClient } from './llm-client.js';
import { LlmConfig } from './llm-config.js';

@Module({
  providers: [LlmConfig, LanguageModelProvider, { provide: LlmClient, useClass: AiSdkLlmClient }],
  exports: [LlmClient, LanguageModelProvider],
})
export class LlmModule {}
