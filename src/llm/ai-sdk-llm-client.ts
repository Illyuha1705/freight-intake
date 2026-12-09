import { readFile } from 'node:fs/promises';
import { createAzure } from '@ai-sdk/azure';
import { createOpenAI } from '@ai-sdk/openai';
import { Injectable, Logger } from '@nestjs/common';
import { APICallError, generateText, jsonSchema, NoObjectGeneratedError, Output, type LanguageModel } from 'ai';
import { LlmClient, type StructuredRequest } from './llm-client.js';
import { LlmConfig, type LlmProviderConfig } from './llm-config.js';

interface ModelTarget {
  provider: LlmProviderConfig['provider'];
  model: LanguageModel;
}

class LlmRefusalError extends Error {
  override readonly name = 'LlmRefusalError';
}

@Injectable()
export class AiSdkLlmClient implements LlmClient {
  private readonly logger = new Logger(AiSdkLlmClient.name);
  private targets?: ModelTarget[];

  constructor(private readonly config: LlmConfig) {}

  async generate(request: StructuredRequest): Promise<unknown> {
    const promptParts = await Promise.all([
      readFile(new URL('./templates/assistant-instructions.md', import.meta.url), 'utf8'),
      readFile(request.promptFile, 'utf8'),
    ]);
    const instructions = promptParts.map((part) => part.trim()).join('\n\n');
    this.targets ??= this.config.getProviders().map((provider) => ({
      provider: provider.provider,
      model: this.createModel(provider),
    }));
    const [primary, fallback] = this.targets;
    try {
      return await this.generateWith(primary, request, instructions);
    } catch (error) {
      if (
        !fallback || error instanceof LlmRefusalError
        || (APICallError.isInstance(error) && !error.isRetryable)
      ) {
        throw error;
      }
      this.logger.warn({
        event: 'llm_fallback',
        emailId: request.emailId,
        schema: request.schemaName,
        primary: primary.provider,
        fallback: fallback.provider,
      });
      return this.generateWith(fallback, request, instructions);
    }
  }

  private createModel(config: LlmProviderConfig): LanguageModel {
    if (config.provider === 'azure') {
      return createAzure({ baseURL: config.baseURL, apiKey: config.apiKey })
        .responses(config.deployment);
    }
    return createOpenAI({ apiKey: config.apiKey, baseURL: 'https://api.openai.com/v1' })
      .responses(config.model);
  }

  private async generateWith(
    target: ModelTarget,
    request: StructuredRequest,
    instructions: string,
  ): Promise<unknown> {
    const call = { emailId: request.emailId, provider: target.provider, schema: request.schemaName };
    const startedAt = Date.now();
    this.logger.log({ event: 'llm_attempt', ...call });
    try {
      const result = await generateText({
        model: target.model,
        system: instructions,
        prompt: request.input,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(20_000),
        providerOptions: { openai: { store: false } },
        output: Output.object({ name: request.schemaName, schema: jsonSchema(request.schema) }),
      });
      if (result.finishReason === 'content-filter') {
        throw new LlmRefusalError('The model declined to produce an answer');
      }
      if (result.finishReason === 'length') {
        throw new Error('The model returned an incomplete structured response');
      }
      const rawOutput = result.output;
      this.logger.log({
        event: 'llm_completed',
        ...call,
        durationMs: Date.now() - startedAt,
        rawOutput,
      });
      return rawOutput;
    } catch (error) {
      const failure = NoObjectGeneratedError.isInstance(error) && error.finishReason === 'content-filter'
        ? new LlmRefusalError('The model declined to produce an answer', { cause: error })
        : error;
      this.logger.warn({
        event: 'llm_failed',
        ...call,
        durationMs: Date.now() - startedAt,
        error: failure instanceof Error ? failure.name : 'UnknownError',
      });
      throw failure;
    }
  }
}
