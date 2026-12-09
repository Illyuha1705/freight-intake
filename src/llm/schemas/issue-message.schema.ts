import type { JSONSchema } from 'json-schema-to-ts';

export const issueMessageSchema = {
  type: 'object',
  properties: { message: { type: 'string', minLength: 1 } },
  required: ['message'],
  additionalProperties: false,
} as const satisfies JSONSchema;
