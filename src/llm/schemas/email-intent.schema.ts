import type { FromSchema, JSONSchema } from 'json-schema-to-ts';

export const emailIntentSchema = {
  type: 'object',
  properties: { intent: { type: 'string', enum: ['quote_request', 'ignore_unrelated'] } },
  required: ['intent'],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type EmailIntent = FromSchema<typeof emailIntentSchema>['intent'];
