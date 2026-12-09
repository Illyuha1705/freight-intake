import { readFile } from 'node:fs/promises';
import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { expect, vi } from 'vitest';
import { AppModule } from '../../dist/app.module.js';
import { EmailService } from '../../dist/emails/email.service.js';
import { LlmClient } from '../../dist/llm/llm-client.js';
import { LlmConfig } from '../../dist/llm/llm-config.js';
import { QuoteIntakeService } from '../../dist/email-intake/quote-intake.service.js';

type IntakeResult = Awaited<ReturnType<QuoteIntakeService['process']>>;

function measurementValues<T extends { source: string }>(measurement: T | null) {
  if (!measurement) {
    return null;
  }
  const { source, ...values } = measurement;
  expect(source.trim(), 'An extracted measurement should include source evidence').not.toBe('');
  return values;
}

function comparableResult(result: IntakeResult) {
  if (!('shipment' in result)) {
    return result;
  }
  const shipment = {
    ...result.shipment,
    totalWeight: measurementValues(result.shipment.totalWeight),
    dimensions: measurementValues(result.shipment.dimensions),
  };
  if (!('handoff' in result)) {
    return { ...result, shipment };
  }
  const { draft, ...recipient } = result.handoff;
  expect(draft.trim(), 'The handoff should include a draft').not.toBe('');
  return { ...result, shipment, handoff: recipient };
}

export async function verifyLlmFixture(name: string): Promise<void> {
  const [email, expectedJson] = await Promise.all([
    readFile(new URL(`../fixtures/${name}.eml`, import.meta.url)),
    readFile(new URL(`../fixtures/${name}.expected.json`, import.meta.url), 'utf8'),
  ]);
  const expected = JSON.parse(expectedJson);
  const expectedStages = ['email_intent'];
  if (expected.intent === 'quote_request') {
    expectedStages.push('shipment_details');
  }
  if (expected.handoff) {
    expectedStages.push('issue_message');
  }

  vi.stubEnv('DATABASE_URL', '');
  let app: INestApplicationContext | undefined;
  try {
    app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
    app.get(LlmConfig).getProviders();
    const intake = app.get(QuoteIntakeService);
    const llm = app.get(LlmClient);
    const emailService = app.get(EmailService);

    const completed: Array<{ stage: string; result: unknown }> = [];
    const generate = llm.generate.bind(llm);
    vi.spyOn(llm, 'generate').mockImplementation(async (request) => {
      const result = await generate(request);
      completed.push({ stage: request.schemaName, result });
      return result;
    });

    const send = emailService.sendEmail.bind(emailService);
    const sendEmail = vi.spyOn(emailService, 'sendEmail').mockImplementation((message, emailId) => {
      const lastCall = completed.at(-1);
      expect(lastCall).toMatchObject({ stage: 'issue_message', result: { message: expect.any(String) } });
      const { message: draft } = lastCall!.result as { message: string };
      expect(message.draft).toBe(draft.trim());
      send(message, emailId);
    });

    const actual = await intake.process(email);
    expect(comparableResult(actual)).toStrictEqual(expected);
    expect(completed.map(({ stage }) => stage)).toEqual(expectedStages);
    const sentDrafts = sendEmail.mock.calls.map(([handoff]) => handoff);
    expect(sentDrafts).toEqual('handoff' in actual ? [actual.handoff] : []);
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    await app?.close();
  }
}
