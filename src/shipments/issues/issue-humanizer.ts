import { Injectable, Logger } from '@nestjs/common';
import { LlmClient } from '../../llm/llm-client.js';
import { issueMessageSchema, parseIssueMessage } from './issue-message.schema.js';
import type { ShipmentIssue } from '../shipment-validator.js';

type IssueRecipient = 'sender' | 'coordinator';

@Injectable()
export class IssueHumanizer {
  private readonly logger = new Logger(IssueHumanizer.name);

  constructor(private readonly llmClient: LlmClient) {}

  async humanize(recipient: IssueRecipient, issues: ShipmentIssue[]): Promise<string> {
    try {
      return await this.llmClient.generate({
        schemaName: 'issue_message',
        schema: issueMessageSchema,
        promptFile: new URL('./issue-humanizer.md', import.meta.url),
        input: JSON.stringify({ recipient, issues }),
        parseOutput: parseIssueMessage,
      });
    } catch {
      this.logger.warn({ event: 'issue_message_template_used', recipient });
      const heading = recipient === 'sender'
        ? 'Could you confirm these shipment details?'
        : 'Please review this freight request.';
      return [heading, ...issues.map(({ message }) => `- ${message}`)].join('\n');
    }
  }
}
