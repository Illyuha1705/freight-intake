import type { FromSchema, JSONSchema } from 'json-schema-to-ts';

export const emailIntentSchema = {
  type: 'object',
  properties: { intent: { type: 'string', enum: ['quote_request', 'ignore_unrelated'] } },
  required: ['intent'],
  additionalProperties: false,
} as const satisfies JSONSchema;

export const threadIntentSchema = {
  ...emailIntentSchema,
  properties: { intent: { type: 'string', enum: [...emailIntentSchema.properties.intent.enum, 'quote_reply'] } },
} as const satisfies JSONSchema;

export type EmailIntent = FromSchema<typeof threadIntentSchema>['intent'];
