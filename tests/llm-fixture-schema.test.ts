import { readFile } from 'node:fs/promises';
import { test } from 'vitest';
import type { QuoteIntakeService } from '../dist/email-intake/quote-intake.service.js';
import { emailIntentSchema } from '../dist/llm/schemas/email-intent.schema.js';
import { issueMessageSchema } from '../dist/llm/schemas/issue-message.schema.js';
import { shipmentDetailsSchema } from '../dist/llm/schemas/shipment-details.schema.js';
import { expectJsonSchema } from './expect-json-schema.js';

type FixtureResult = Extract<Awaited<ReturnType<QuoteIntakeService['process']>>, { intent: string }>;

test.each(['relevant', 'unrelated', 'missing-details', 'unsupported'])(
  '%s expected fixture conforms to the LLM schemas',
  async (name) => {
    const source = await readFile(new URL(`./fixtures/${name}.expected.json`, import.meta.url), 'utf8');
    const fixture: FixtureResult = JSON.parse(source);

    expectJsonSchema(emailIntentSchema, { intent: fixture.intent }, 'email_intent');
    if (fixture.intent === 'quote_request') {
      expectJsonSchema(shipmentDetailsSchema, fixture.shipment, 'validate_shipment');
      if (fixture.status !== 'ready_for_pricing') {
        expectJsonSchema(issueMessageSchema, { message: fixture.handoff?.draft }, 'issue_message');
      }
    }
  },
);
