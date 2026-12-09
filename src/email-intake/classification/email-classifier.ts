import { Injectable } from '@nestjs/common';
import { LlmClient } from '../../llm/llm-client.js';
import { emailIntentSchema, type EmailIntent } from '../../llm/schemas/email-intent.schema.js';

@Injectable()
export class EmailClassifier {
  constructor(private readonly llmClient: LlmClient) {}

  async classify(subject: string, body: string, emailId?: string): Promise<EmailIntent> {
    const output = await this.llmClient.generate({
      schemaName: 'email_intent',
      schema: emailIntentSchema,
      promptFile: new URL('../../llm/templates/email-classifier.md', import.meta.url),
      input: JSON.stringify({ subject, body }),
      emailId,
    });

    if (
      typeof output === 'object' && output !== null && 'intent' in output
      && (output.intent === 'quote_request' || output.intent === 'ignore_unrelated')
    ) {
      return output.intent;
    }
    throw new Error('Invalid email classification');
  }
}
