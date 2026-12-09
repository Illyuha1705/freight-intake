const intents = ['quote_request', 'ignore_unrelated'] as const;
export type EmailIntent = (typeof intents)[number];

export const emailIntentSchema = {
  type: 'object',
  properties: { intent: { type: 'string', enum: intents } },
  required: ['intent'],
  additionalProperties: false,
};

export function parseEmailIntent(output: unknown): EmailIntent {
  if (
    typeof output === 'object' && output !== null && 'intent' in output
    && Object.keys(output).length === 1
  ) {
    const { intent } = output;
    const allowedIntent = intents.find((allowed) => allowed === intent);
    if (allowedIntent) {
      return allowedIntent;
    }
  }
  throw new Error('Invalid email classification');
}
