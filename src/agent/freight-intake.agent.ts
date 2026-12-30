import { readFile } from 'node:fs/promises';
import { Injectable, Logger } from '@nestjs/common';
import { APICallError, isStepCount, ToolLoopAgent } from 'ai';
import { LanguageModelProvider, type ModelTarget } from '../llm/language-model.provider.js';
import { QuoteProcessingService, type QuoteProcessingResult } from '../shipments/quote-processing.service.js';
import { AgentRunState } from './agent-run-state.js';
import { createFreightIntakeTools } from './freight-intake.tools.js';

const promptFile = new URL('../llm/templates/freight-intake-agent.md', import.meta.url);
const instructions = (await readFile(promptFile, 'utf8')).trim();

interface QuoteEmail {
  subject: string;
  body: string;
  sender: string;
  emailId?: string;
}

@Injectable()
export class FreightIntakeAgent {
  private readonly logger = new Logger(FreightIntakeAgent.name);

  constructor(
    private readonly modelProvider: LanguageModelProvider,
    private readonly quotes: QuoteProcessingService,
  ) {}

  async run(email: QuoteEmail): Promise<QuoteProcessingResult> {
    const { primary, fallback } = this.modelProvider.getModels();
    try {
      return await this.runWith(primary, email);
    } catch (error) {
      if (!fallback || !APICallError.isInstance(error) || !error.isRetryable) {
        throw error;
      }
      this.logger.warn({ event: 'agent_fallback', emailId: email.emailId, from: primary.provider, to: fallback.provider });
      return this.runWith(fallback, email);
    }
  }

  private async runWith(target: ModelTarget, email: QuoteEmail): Promise<QuoteProcessingResult> {
    const { subject, body, sender, emailId } = email;
    const state = new AgentRunState();
    const agent = new ToolLoopAgent({
      model: target.model,
      instructions,
      tools: createFreightIntakeTools(this.quotes, { sender, emailId }, state),
      toolChoice: 'required',
      toolCallConcurrency: 1,
      providerOptions: { openai: { store: false, parallelToolCalls: false } },
      maxRetries: 0,
      timeout: 60_000,
      stopWhen: [isStepCount(5), () => state.finalAction !== undefined],
      repairToolCall: async ({ toolCall }) => {
        // Malformed corrections never reach the validator. Let the model retry with fresh data.
        if (toolCall.toolName === 'validate_shipment') {
          state.clearValidation();
        }
        return null;
      },
      onToolExecutionStart: ({ toolCall }) => {
        this.logger.log({
          event: 'agent_tool_call',
          emailId,
          provider: target.provider,
          tool: toolCall.toolName,
          rawOutput: toolCall.input,
        });
      },
    });

    await agent.generate({ prompt: JSON.stringify({ subject, body }) });
    return state.getResult();
  }
}
