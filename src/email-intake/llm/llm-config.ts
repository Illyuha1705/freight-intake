import { Injectable } from '@nestjs/common';

export type LlmProviderConfig =
  | { provider: 'azure'; baseURL: string; apiKey: string; deployment: string }
  | { provider: 'openai'; apiKey: string; model: string };

@Injectable()
export class LlmConfig {
  getProviders(): LlmProviderConfig[] {
    const primary = process.env.LLM_PROVIDER?.trim() || 'openai';

    const providers = [this.readProvider(primary, 'LLM_PROVIDER')];
    const fallback = process.env.LLM_FALLBACK_PROVIDER?.trim();
    if (fallback) {
      if (fallback === primary) {
        throw new Error('LLM_FALLBACK_PROVIDER must differ from LLM_PROVIDER');
      }
      providers.push(this.readProvider(fallback, 'LLM_FALLBACK_PROVIDER'));
    }
    return providers;
  }

  private readProvider(provider: string, variable: string): LlmProviderConfig {
    switch (provider) {
      case 'azure':
        return {
          provider,
          baseURL: this.require('AZURE_OPENAI_BASE_URL'),
          apiKey: this.require('AZURE_OPENAI_API_KEY'),
          deployment: this.require('AZURE_OPENAI_DEPLOYMENT'),
        };
      case 'openai':
        return {
          provider,
          apiKey: this.require('OPENAI_API_KEY'),
          model: process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini',
        };
      default:
        throw new Error(`${variable} must name an available LLM provider`);
    }
  }

  private require(variable: string): string {
    const value = process.env[variable]?.trim();
    if (!value) {
      throw new Error(`${variable} is required for the configured LLM provider`);
    }
    return value;
  }
}
