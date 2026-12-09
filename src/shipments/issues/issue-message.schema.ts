import type { FromSchema, JSONSchema } from 'json-schema-to-ts';
import { outputValidator } from '../../llm/output-validator.js';

export const issueMessageSchema = {
  type: 'object',
  properties: { message: { type: 'string', minLength: 1 } },
  required: ['message'],
  additionalProperties: false,
} as const satisfies JSONSchema;

const validateIssueMessage = outputValidator.compile<FromSchema<typeof issueMessageSchema>>(issueMessageSchema);

export function parseIssueMessage(output: unknown): string {
  if (validateIssueMessage(output)) {
    const message = output.message.trim();
    if (message) {
      return message;
    }
  }
  throw new Error('Invalid issue message');
}
