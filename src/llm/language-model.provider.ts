import { createAzure } from '@ai-sdk/azure';
import { createOpenAI } from '@ai-sdk/openai';
import { Injectable } from '@nestjs/common';
import type { LanguageModel } from 'ai';
import { LlmConfig, type LlmProviderConfig } from './llm-config.js';

export interface ModelTarget {
  readonly provider: LlmProviderConfig['provider'];
  readonly model: LanguageModel;
}

interface ConfiguredModels {
  readonly primary: ModelTarget;
  readonly fallback?: ModelTarget;
}

@Injectable()
export class LanguageModelProvider {
  private models?: ConfiguredModels;

  constructor(private readonly config: LlmConfig) {}

  getModels(): ConfiguredModels {
    if (!this.models) {
      const [primary, fallback] = this.config.getProviders();
      this.models = {
        primary: this.createTarget(primary),
        fallback: fallback ? this.createTarget(fallback) : undefined,
      };
    }
    return this.models;
  }

  private createTarget(config: LlmProviderConfig): ModelTarget {
    const model = config.provider === 'azure'
      ? createAzure({ baseURL: config.baseURL, apiKey: config.apiKey }).responses(config.deployment)
      : createOpenAI({ baseURL: 'https://api.openai.com/v1', apiKey: config.apiKey }).responses(config.model);
    return { provider: config.provider, model };
  }
}
