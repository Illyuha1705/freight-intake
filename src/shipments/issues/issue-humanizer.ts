import { Injectable, Logger } from '@nestjs/common';
import { LlmClient } from '../../llm/llm-client.js';
import { issueMessageSchema } from '../../llm/schemas/issue-message.schema.js';
import type { ShipmentIssue } from '../shipment-validator.js';

type IssueRecipient = 'sender' | 'coordinator';

@Injectable()
export class IssueHumanizer {
  private readonly logger = new Logger(IssueHumanizer.name);

  constructor(private readonly llmClient: LlmClient) {}

  async humanize(recipient: IssueRecipient, issues: ShipmentIssue[], emailId?: string): Promise<string> {
    try {
      const output = await this.llmClient.generate({
        schemaName: 'issue_message',
        schema: issueMessageSchema,
        promptFile: new URL('../../llm/templates/issue-humanizer.md', import.meta.url),
        input: JSON.stringify({ recipient, issues }),
        emailId,
      });

      if (typeof output === 'object' && output !== null && 'message' in output && typeof output.message === 'string') {
        const draft = output.message.trim();
        if (draft) {
          return draft;
        }
      }
      throw new Error('Invalid issue message');
    } catch {
      this.logger.warn({ event: 'issue_message_template_used', emailId, recipient });
      const heading = recipient === 'sender'
        ? 'Could you confirm these shipment details?'
        : 'Please review this freight request.';
      return [heading, ...issues.map(({ message }) => `- ${message}`)].join('\n');
    }
  }
}
