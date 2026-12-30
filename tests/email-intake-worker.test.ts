import { readFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { afterEach, expect, test, vi } from 'vitest';
import { AppModule } from '../dist/app.module.js';
import { FreightIntakeAgent } from '../dist/agent/freight-intake.agent.js';
import type { QuoteIntakeService } from '../dist/email-intake/quote-intake.service.js';
import { InboundEmailRepository } from '../dist/email-intake/storage/inbound-email.repository.js';
import { EmailIntakeWorker } from '../dist/email-intake/worker/email-intake.worker.js';
import { EmailService } from '../dist/emails/email.service.js';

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

  vi.stubGlobal('fetch', provider);
  vi.stubEnv('DATABASE_URL', '');
  vi.stubEnv('LLM_PROVIDER', 'openai');
  vi.stubEnv('LLM_FALLBACK_PROVIDER', '');
  vi.stubEnv('OPENAI_API_KEY', 'test');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  try {
    const repository = app.get(InboundEmailRepository);
    vi.spyOn(repository, 'findPending').mockResolvedValue([{ id: '42', source }]);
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
