import type { FromSchema, JSONSchema } from 'json-schema-to-ts';
import { outputValidator } from '../../llm/output-validator.js';

export const emailIntentSchema = {
  type: 'object',
  properties: { intent: { type: 'string', enum: ['quote_request', 'ignore_unrelated'] } },
  required: ['intent'],
  additionalProperties: false,
} as const satisfies JSONSchema;

type EmailClassification = FromSchema<typeof emailIntentSchema>;
export type EmailIntent = EmailClassification['intent'];

const validateEmailClassification = outputValidator.compile<EmailClassification>(emailIntentSchema);

export function parseEmailIntent(output: unknown): EmailIntent {
  if (!validateEmailClassification(output)) {
    throw new Error('Invalid email classification');
  }
  return output.intent;
}
