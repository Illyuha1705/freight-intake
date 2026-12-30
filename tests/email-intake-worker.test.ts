import { readFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { afterEach, expect, test, vi } from 'vitest';
import { AppModule } from '../dist/app.module.js';
import { FreightIntakeAgent } from '../dist/agent/freight-intake.agent.js';
import { QuoteIntakeService } from '../dist/email-intake/quote-intake.service.js';
import { InboundEmailRepository } from '../dist/email-intake/storage/inbound-email.repository.js';
import { EmailIntakeWorker } from '../dist/email-intake/worker/email-intake.worker.js';
import { EmailService } from '../dist/emails/email.service.js';
import type { QuoteProcessingResult } from '../dist/shipments/quote-processing.service.js';

type FixtureResult = Extract<Awaited<ReturnType<QuoteIntakeService['process']>>, { intent: string }>;

function message(value: object) {
  return Response.json({
    id: 'resp_message', status: 'completed',
    output: [{
      type: 'message', id: 'msg_test', role: 'assistant', status: 'completed',
      content: [{ type: 'output_text', text: JSON.stringify(value), annotations: [] }],
    }],
  });
}

function toolCall(name: string, input: object = {}) {
  return Response.json({
    id: `resp_${name}`, status: 'completed',
    output: [{
      type: 'function_call', id: `fc_${name}`, call_id: `call_${name}`, name, arguments: JSON.stringify(input),
    }],
  });
}

function startApp(provider: typeof fetch) {
  vi.stubGlobal('fetch', provider);
  vi.stubEnv('DATABASE_URL', '');
  vi.stubEnv('LLM_PROVIDER', 'openai');
  vi.stubEnv('LLM_FALLBACK_PROVIDER', '');
  vi.stubEnv('OPENAI_API_KEY', 'test');
  return NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
}

async function quoteFixture(name: string): Promise<QuoteProcessingResult> {
  return JSON.parse(await readFile(new URL(`./fixtures/${name}.expected.json`, import.meta.url), 'utf8'));
}

function modelInput(options?: RequestInit) {
  const { input } = JSON.parse(String(options?.body));
  return JSON.parse(input.find((item: { role: string }) => item.role === 'user').content[0].text);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each([
  ['relevant', 'create_pricing_request'],
  ['missing-details', 'draft_customer_reply'],
  ['unsupported', 'escalate_to_coordinator'],
  ['unrelated', undefined],
] as const)('worker processes %s and saves the expected result', async (name, action) => {
  const [source, expectedJson] = await Promise.all([
    readFile(new URL(`./fixtures/${name}.eml`, import.meta.url)),
    readFile(new URL(`./fixtures/${name}.expected.json`, import.meta.url), 'utf8'),
  ]);
  const expected: FixtureResult = JSON.parse(expectedJson);
  const provider = vi.fn<typeof fetch>().mockResolvedValueOnce(message({ intent: expected.intent }));
  if (action && expected.intent === 'quote_request') {
    provider.mockResolvedValueOnce(toolCall('validate_shipment', expected.shipment));
    provider.mockResolvedValueOnce(toolCall(action));
  }
  if ('handoff' in expected) {
    provider.mockResolvedValueOnce(message({ message: expected.handoff.draft }));
  }

  const app = await startApp(provider);
  try {
    const repository = app.get(InboundEmailRepository);
    vi.spyOn(repository, 'startAttempt').mockResolvedValue(1);
    vi.spyOn(repository, 'findPending').mockResolvedValue([{ id: '42', mailboxId: '1', threadId: null, source }]);
    const complete = vi.spyOn(repository, 'complete').mockResolvedValue(undefined);
    const run = vi.spyOn(app.get(FreightIntakeAgent), 'run');
    const send = vi.spyOn(app.get(EmailService), 'sendEmail');

    await app.get(EmailIntakeWorker).runOnce();

    if (action) {
      expect(run).toHaveBeenCalledExactlyOnceWith({
        emailId: '42',
        sender: 'customer@example.test',
        subject: expect.stringMatching(/\S/),
        body: expect.stringMatching(/\S/),
      });
    } else {
      expect(run).not.toHaveBeenCalled();
    }
    expect(complete.mock.calls).toStrictEqual([['42', expected]]);
    expect(send.mock.calls).toStrictEqual('handoff' in expected ? [[expected.handoff, '42']] : []);
  } finally {
    await app.close();
  }
});

test('a weight reply completes the open quote across two worker polls', async () => {
  const first = await readFile(new URL('./fixtures/missing-details.eml', import.meta.url));
  const reply = await readFile(new URL('./fixtures/weight-reply.eml', import.meta.url));
  const open = await quoteFixture('missing-details');
  if (open.status !== 'missing_details') throw new Error('Expected an incomplete shipment');
  const totalWeight = { value: 500, unit: 'kg', source: '500 kg' };
  const provider = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(message({ intent: 'quote_request' }))
    .mockResolvedValueOnce(toolCall('validate_shipment', open.shipment))
    .mockResolvedValueOnce(toolCall('draft_customer_reply'))
    .mockResolvedValueOnce(message({ message: open.handoff.draft }))
    .mockResolvedValueOnce(message({ intent: 'quote_reply' }))
    .mockResolvedValueOnce(toolCall('validate_shipment', { ...open.shipment, totalWeight }))
    .mockResolvedValueOnce(toolCall('create_pricing_request'));
  const app = await startApp(provider);
  try {
    const repository = app.get(InboundEmailRepository);
    vi.spyOn(repository, 'startAttempt').mockResolvedValue(1);
    const thread = { mailboxId: '3', threadId: 'thread-123' };
    vi.spyOn(repository, 'findPending')
      .mockResolvedValueOnce([{ ...thread, id: '41', source: first }])
      .mockResolvedValueOnce([{ ...thread, id: '42', source: reply }]);
    const complete = vi.spyOn(repository, 'complete').mockResolvedValue(undefined);
    const query = vi.spyOn(app.get(DataSource), 'query').mockResolvedValueOnce([]);
    const worker = app.get(EmailIntakeWorker);
    await worker.runOnce();
    expect(complete).toHaveBeenCalledWith('41', open);
    query.mockResolvedValueOnce([{ result: complete.mock.calls[0][1] }]);
    await worker.runOnce();

    expect(query).toHaveBeenLastCalledWith(expect.any(String), ['3', 'thread-123', '42']);
    const input = {
      subject: 'Re: Air freight quote without weight',
      body: "Sure, it's 500 kg.",
      previousContext: { shipment: open.shipment, issues: open.issues },
    };
    expect(modelInput(provider.mock.calls[4][1])).toEqual(input);
    expect(modelInput(provider.mock.calls[5][1])).toEqual(input);
    expect(complete.mock.calls[1]).toEqual(['42', expect.objectContaining({
      intent: 'quote_request',
      status: 'ready_for_pricing',
      pricingRequest: {
        transportMode: 'air', origin: 'JFK', destination: 'FRA',
        totalWeight: { value: 500, unit: 'kg' },
        dimensions: { length: 80, width: 60, height: 50, unit: 'cm' },
      },
    })]);
    expect(provider).toHaveBeenCalledTimes(7);
  } finally {
    await app.close();
  }
});

test.each([
  ['another sender', 'missing-details', 'other@example.test', false],
  ['a completed quote', 'relevant', 'customer@example.test', false],
  ['an escalated quote', 'unsupported', 'customer@example.test', false],
  ['a new request in the same thread', 'missing-details', 'customer@example.test', true],
] as const)('keeps previous shipment facts out of a new agent run for %s', async (_, fixture, sender, hasContext) => {
  const previous = await quoteFixture(fixture);
  const source = Buffer.from(`From: ${sender}\r\nSubject: New quote\r\n\r\nPlease quote a new shipment.`);
  const provider = vi.fn<typeof fetch>().mockResolvedValueOnce(message({ intent: 'quote_request' }));
  const app = await startApp(provider);
  try {
    const run = vi.spyOn(app.get(FreightIntakeAgent), 'run').mockResolvedValue(await quoteFixture('relevant'));
    await app.get(QuoteIntakeService).process(source, '42', previous);
    const input = modelInput(provider.mock.calls[0][1]);
    expect('previousContext' in input).toBe(hasContext);
    expect(run.mock.calls[0][0].previousContext).toBeUndefined();
  } finally {
    await app.close();
  }
});

async function pendingEmail(provider: typeof fetch) {
  const source = await readFile(new URL('./fixtures/relevant.eml', import.meta.url));
  const app = await startApp(provider);
  const repository = app.get(InboundEmailRepository);
  vi.spyOn(repository, 'findPending').mockResolvedValue([{ id: '42', mailboxId: '1', threadId: null, source }]);
  const complete = vi.spyOn(repository, 'complete').mockResolvedValue(undefined);
  const start = vi.spyOn(repository, 'startAttempt').mockResolvedValue(1);
  return { app, worker: app.get(EmailIntakeWorker), complete, start };
}

function unavailable() {
  return Response.json({ error: { message: 'Unavailable', type: 'server_error' } }, { status: 503 });
}

test('a temporary failure can recover on a later poll', async () => {
  const provider = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(unavailable())
    .mockResolvedValueOnce(message({ intent: 'ignore_unrelated' }));
  const { app, worker, complete, start } = await pendingEmail(provider);
  try {
    start.mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    await worker.runOnce();
    expect(complete).not.toHaveBeenCalled();
    await worker.runOnce();
    expect(complete).toHaveBeenCalledExactlyOnceWith('42', expect.objectContaining({ intent: 'ignore_unrelated' }));
  } finally {
    await app.close();
  }
});

test('three failed worker attempts finish the email and an interrupted final attempt makes no extra call', async () => {
  const provider = vi.fn<typeof fetch>().mockImplementation(async () => unavailable());
  const { app, worker, complete, start } = await pendingEmail(provider);
  try {
    start.mockResolvedValueOnce(1).mockResolvedValueOnce(2).mockResolvedValueOnce(3).mockResolvedValueOnce(undefined);
    await worker.runOnce();
    await worker.runOnce();
    expect(complete).not.toHaveBeenCalled();
    expect(start).toHaveBeenCalledWith('42', 3);
    complete.mockRejectedValueOnce(new Error('Database unavailable'));
    await worker.runOnce();
    await worker.runOnce();
    expect(provider).toHaveBeenCalledTimes(3);
    expect(complete).toHaveBeenCalledTimes(2);
    for (const [, result] of complete.mock.calls) {
      expect(result).toMatchObject({ status: 'failed', reason: 'attempt_limit', summary: expect.any(String) });
    }
  } finally {
    await app.close();
  }
});

test.each([
  ['classifier refusal', 'model_refusal'],
  ['agent refusal', 'model_refusal'],
  ['invalid credentials', 'provider_error'],
])('ends processing immediately on %s', async (scenario, reason) => {
  const provider = vi.fn<typeof fetch>();
  if (scenario === 'agent refusal') provider.mockResolvedValueOnce(message({ intent: 'quote_request' }));
  provider.mockResolvedValueOnce(scenario === 'invalid credentials'
    ? Response.json({ error: { message: 'Invalid key', type: 'invalid_request_error' } }, { status: 401 })
    : Response.json({
      id: 'resp_refusal', status: 'completed',
      output: [{
        type: 'message', id: 'msg_refusal', role: 'assistant', status: 'completed',
        content: [{ type: 'refusal', refusal: 'Declined' }],
      }],
    }));
  const { app, worker, complete } = await pendingEmail(provider);
  try {
    await worker.runOnce();
    expect(complete).toHaveBeenCalledExactlyOnceWith('42', { status: 'failed', reason, summary: expect.any(String) });
    expect(provider).toHaveBeenCalledTimes(scenario === 'agent refusal' ? 2 : 1);
  } finally {
    await app.close();
  }
});
