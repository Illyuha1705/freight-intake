import { Injectable } from '@nestjs/common';
import { LlmClient } from '../../llm/llm-client.js';
import { emailIntentSchema, parseEmailIntent, type EmailIntent } from './email-intent.schema.js';

@Injectable()
export class EmailClassifier {
  constructor(private readonly llmClient: LlmClient) {}

  async classify(subject: string, body: string): Promise<EmailIntent> {
    return this.llmClient.generate({
      schemaName: 'email_intent',
      schema: emailIntentSchema,
      promptFile: new URL('./email-classifier.md', import.meta.url),
      input: JSON.stringify({ subject, body }),
      parseOutput: parseEmailIntent,
    });
  }
}
