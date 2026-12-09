import { Injectable } from '@nestjs/common';
import { LlmClient, type StructuredRequest } from './llm-client.js';

@Injectable()
export class MockLlmClient implements LlmClient {
  async generate(_request: StructuredRequest): Promise<unknown> {
    return { intent: process.env.MOCK_EMAIL_INTENT || 'ignore_unrelated' };
  }
}
