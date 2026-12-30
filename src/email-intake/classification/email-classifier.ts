import { Injectable } from '@nestjs/common';
import { LlmClient } from '../../llm/llm-client.js';
import { emailIntentSchema, threadIntentSchema, type EmailIntent } from '../../llm/schemas/email-intent.schema.js';
import type { OpenQuoteContext } from '../../shipments/quote-processing.service.js';

@Injectable()
export class EmailClassifier {
  constructor(private readonly llmClient: LlmClient) {}

  async classify(
    subject: string,
    body: string,
    emailId?: string,
    previousContext?: OpenQuoteContext,
  ): Promise<EmailIntent> {
    const schema = previousContext ? threadIntentSchema : emailIntentSchema;
    const output = await this.llmClient.generate({
      schemaName: 'email_intent',
      schema,
      promptFile: new URL('../../llm/templates/email-classifier.md', import.meta.url),
      input: JSON.stringify({ subject, body, previousContext }),
      emailId,
    });

    if (typeof output === 'object' && output !== null && 'intent' in output) {
      const intent = schema.properties.intent.enum.find(value => value === output.intent);
      if (intent) {
        return intent;
      }
    }
    throw new Error('Invalid email classification');
  }
}
