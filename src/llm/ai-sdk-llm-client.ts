import { readFile } from 'node:fs/promises';
import { Injectable, Logger } from '@nestjs/common';
import { APICallError, generateText, jsonSchema, NoObjectGeneratedError, Output } from 'ai';
import { LanguageModelProvider, type ModelTarget } from './language-model.provider.js';
import { LlmClient, type StructuredRequest } from './llm-client.js';

class LlmRefusalError extends Error {
  override readonly name = 'LlmRefusalError';
}

@Injectable()
export class AiSdkLlmClient implements LlmClient {
  private readonly logger = new Logger(AiSdkLlmClient.name);

  constructor(private readonly modelProvider: LanguageModelProvider) {}

  async generate(request: StructuredRequest): Promise<unknown> {
    const promptParts = await Promise.all([
      readFile(new URL('./templates/assistant-instructions.md', import.meta.url), 'utf8'),
      readFile(request.promptFile, 'utf8'),
    ]);
    const instructions = promptParts.map((part) => part.trim()).join('\n\n');
    const { primary, fallback } = this.modelProvider.getModels();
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
