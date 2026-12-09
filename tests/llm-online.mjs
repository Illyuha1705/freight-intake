import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../dist/app.module.js';
import { LlmClient } from '../dist/email-intake/llm/llm-client.js';
import { LlmConfig } from '../dist/email-intake/llm/llm-config.js';
import { QuoteIntakeService } from '../dist/email-intake/quote-intake.service.js';

const fixtures = ['relevant', 'unrelated', 'missing-details', 'unsupported'];
const requested = process.argv.slice(2);
const selected = requested.length > 0 ? [...new Set(requested)] : fixtures;
for (const name of selected) {
  assert.ok(fixtures.includes(name), `Unknown fixture "${name}". Available fixtures: ${fixtures.join(', ')}.`);
}

function measurementValues(measurement) {
  if (!measurement) {
    return measurement;
  }
  const { source, ...values } = measurement;
  assert.ok(source.trim(), 'An extracted measurement should include source evidence');
  return values;
}

function comparableResult({ shipment, handoff, ...result }) {
  if (shipment) {
    result.shipment = {
      ...shipment,
      totalWeight: measurementValues(shipment.totalWeight),
      dimensions: measurementValues(shipment.dimensions),
    };
  }
  if (handoff) {
    const { draft, ...recipient } = handoff;
    assert.ok(draft.trim(), 'The handoff should include a draft');
    result.handoff = recipient;
  }
  return result;
}

process.env.DATABASE_URL = '';
const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
try {
  app.get(LlmConfig).getProviders();
  const intake = app.get(QuoteIntakeService);
  const llm = app.get(LlmClient);

  for (const name of selected) {
    await test(name, async (t) => {
      const [email, expectedJson] = await Promise.all([
        readFile(new URL(`./fixtures/${name}.eml`, import.meta.url)),
        readFile(new URL(`./fixtures/${name}.expected.json`, import.meta.url), 'utf8'),
      ]);
      const expected = JSON.parse(expectedJson);
      const expectedStages = ['email_intent'];
      if (expected.intent === 'quote_request') {
        expectedStages.push('shipment_details');
      }
      if (expected.handoff) {
        expectedStages.push('issue_message');
      }

      const completedStages = [];
      const generate = llm.generate.bind(llm);
      t.mock.method(llm, 'generate', async (request) => {
        const result = await generate(request);
        completedStages.push(request.schemaName);
        return result;
      });

      const actual = await intake.process(email);

      assert.deepStrictEqual(comparableResult(actual), expected);
      assert.deepStrictEqual(completedStages, expectedStages);
    });
  }
} finally {
  await app.close();
}
