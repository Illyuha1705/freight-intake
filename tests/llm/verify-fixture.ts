import { readFile } from 'node:fs/promises';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { expect, vi } from 'vitest';
import { AppModule } from '../../dist/app.module.js';
import { EmailService } from '../../dist/emails/email.service.js';
import { LlmClient, type StructuredRequest } from '../../dist/llm/llm-client.js';
import { LlmConfig } from '../../dist/llm/llm-config.js';
import { shipmentDetailsSchema } from '../../dist/llm/schemas/shipment-details.schema.js';
import { QuoteIntakeService } from '../../dist/email-intake/quote-intake.service.js';
import { QuoteProcessingService } from '../../dist/shipments/quote-processing.service.js';
import { expectJsonSchema } from '../expect-json-schema.js';

type FixtureResult = Extract<Awaited<ReturnType<QuoteIntakeService['process']>>, { intent: string }>;

function expectedResult(fixture: FixtureResult) {
  if (!('shipment' in fixture)) {
    return fixture;
  }
  const { totalWeight, dimensions } = fixture.shipment;
  const shipment = {
    ...fixture.shipment,
    totalWeight: totalWeight && { ...totalWeight, source: expect.stringMatching(/\S/) },
    dimensions: dimensions && { ...dimensions, source: expect.stringMatching(/\S/) },
  };
  if (!('handoff' in fixture)) {
    return { ...fixture, shipment };
  }
  return { ...fixture, shipment, handoff: { ...fixture.handoff, draft: expect.stringMatching(/\S/) } };
}

export async function verifyLlmFixture(name: string): Promise<void> {
  const [email, expectedJson] = await Promise.all([
    readFile(new URL(`../fixtures/${name}.eml`, import.meta.url)),
    readFile(new URL(`../fixtures/${name}.expected.json`, import.meta.url), 'utf8'),
  ]);
  const expected: FixtureResult = JSON.parse(expectedJson);
  const expectedStages = ['email_intent'];
  if ('handoff' in expected) {
    expectedStages.push('issue_message');
  }

  vi.stubEnv('DATABASE_URL', '');
  let app: INestApplicationContext | undefined;
  try {
    app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
    app.get(LlmConfig).getProviders();
    const intake = app.get(QuoteIntakeService);
    const validate = vi.spyOn(app.get(QuoteProcessingService), 'validateShipment');
    const llm = app.get(LlmClient);
    const emailService = app.get(EmailService);

    const completed: Array<{ request: StructuredRequest; result: unknown }> = [];
    const generate = llm.generate.bind(llm);
    vi.spyOn(llm, 'generate').mockImplementation(async (request) => {
      const result = await generate(request);
      completed.push({ request, result: structuredClone(result) });
      return result;
    });

    const send = emailService.sendEmail.bind(emailService);
    const sendEmail = vi.spyOn(emailService, 'sendEmail').mockImplementation((message, emailId) => {
      const lastCall = completed.at(-1);
      expect(lastCall).toMatchObject({
        request: { schemaName: 'issue_message' },
        result: { message: expect.any(String) },
      });
      const { message: draft } = lastCall!.result as { message: string };
      expect(message.draft).toBe(draft.trim());
      send(message, emailId);
    });

    const actual = await intake.process(email);
    expect(validate.mock.calls.length > 0).toBe(expected.intent === 'quote_request');
    for (const [shipment] of validate.mock.calls) {
      expectJsonSchema(shipmentDetailsSchema, shipment, 'validate_shipment');
    }
    expect(completed.map(({ request }) => request.schemaName)).toEqual(expectedStages);
    for (const { request, result } of completed) {
      expectJsonSchema(request.schema, result, request.schemaName);
    }
    expect(actual).toStrictEqual(expectedResult(expected));
    const sentDrafts = sendEmail.mock.calls.map(([handoff]) => handoff);
    expect(sentDrafts).toEqual('handoff' in actual ? [actual.handoff] : []);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await app?.close();
  }
}
