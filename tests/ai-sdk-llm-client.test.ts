import { afterEach, expect, test, vi } from 'vitest';
import { Logger } from '@nestjs/common';
import { AiSdkLlmClient } from '../dist/llm/ai-sdk-llm-client.js';
import { LanguageModelProvider } from '../dist/llm/language-model.provider.js';
import { LlmConfig } from '../dist/llm/llm-config.js';
import { emailIntentSchema } from '../dist/llm/schemas/email-intent.schema.js';

Logger.overrideLogger(false);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const openAiEnv = {
  LLM_PROVIDER: 'openai',
  OPENAI_API_KEY: 'test-openai-key',
  OPENAI_MODEL: 'test-openai-model',
};
const azureEnv = {
  AZURE_OPENAI_BASE_URL: 'https://azure.example.test/openai/v1',
  AZURE_OPENAI_API_KEY: 'test-azure-key',
  AZURE_OPENAI_DEPLOYMENT: 'test-azure-deployment',
};

const request = {
  schemaName: 'email_intent',
  schema: emailIntentSchema,
  promptFile: new URL('../dist/llm/templates/email-classifier.md', import.meta.url),
  input: JSON.stringify({ subject: 'Cargo to Helsinki', body: 'Please quote transport for a sample crate.' }),
};
const intent = { intent: 'quote_request' };
const outputFormat = { type: 'json_schema', name: 'email_intent', schema: emailIntentSchema, strict: true };

const openAiRequest = {
  url: 'https://api.openai.com/v1/responses',
  model: openAiEnv.OPENAI_MODEL,
  format: outputFormat,
};
const azureRequest = {
  url: 'https://azure.example.test/openai/v1/responses',
  model: azureEnv.AZURE_OPENAI_DEPLOYMENT,
  format: outputFormat,
};

function stubProviderEnv(env: Record<string, string>) {
  const providerVariables = [...Object.keys(openAiEnv), ...Object.keys(azureEnv), 'LLM_FALLBACK_PROVIDER'];
  for (const variable of providerVariables) {
    vi.stubEnv(variable, env[variable]);
  }
}

function createClient(env: Record<string, string>) {
  stubProviderEnv(env);
  return new AiSdkLlmClient(new LanguageModelProvider(new LlmConfig()));
}

function mockProviderResponses(...responses: Response[]) {
  const requests: Array<{ url: string; model: string; format: unknown }> = [];
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (url, options) => {
    const body = JSON.parse(String(options?.body));
    requests.push({ url: String(url), model: body.model, format: body.text.format });
    const response = responses.shift();
    if (!response) {
      throw new Error('Unexpected provider call');
    }
    return response;
  }));
  return requests;
}

function providerResponse(content: Record<string, unknown>) {
  return Response.json({
    id: 'resp_test',
    status: 'completed',
    output: [{ id: 'msg_test', type: 'message', role: 'assistant', content: [content] }],
    usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 },
  });
}

function successResponse() {
  return providerResponse({ type: 'output_text', text: JSON.stringify(intent), annotations: [] });
}

function providerError(status: number, code: string, message: string) {
  return Response.json({ error: { code, message, type: 'invalid_request_error' } }, { status });
}

test('loads the primary and fallback models on first use and reuses both instances', () => {
  stubProviderEnv({ ...openAiEnv, ...azureEnv, LLM_PROVIDER: 'azure', LLM_FALLBACK_PROVIDER: 'openai' });
  const config = new LlmConfig();
  const getProviders = vi.spyOn(config, 'getProviders');
  const provider = new LanguageModelProvider(config);
  expect(getProviders).not.toHaveBeenCalled();

  const { primary, fallback } = provider.getModels();
  expect(primary.provider).toBe('azure');
  expect(fallback?.provider).toBe('openai');
  expect(provider.getModels().primary.model).toBe(primary.model);
  expect(provider.getModels().fallback?.model).toBe(fallback?.model);
  expect(getProviders).toHaveBeenCalledOnce();
});

test('uses the configured OpenAI model with only OpenAI credentials', async () => {
  const client = createClient(openAiEnv);
  const requests = mockProviderResponses(successResponse());

  await expect(client.generate(request)).resolves.toEqual(intent);
  expect(requests).toEqual([openAiRequest]);
});

test('uses the configured Azure deployment when Azure is primary', async () => {
  const client = createClient({ LLM_PROVIDER: 'azure', ...azureEnv });
  const requests = mockProviderResponses(successResponse());

  await expect(client.generate(request)).resolves.toEqual(intent);
  expect(requests).toEqual([azureRequest]);
});

test('tries the configured Azure deployment once when OpenAI runs out of credits', async () => {
  const client = createClient({ ...openAiEnv, ...azureEnv, LLM_FALLBACK_PROVIDER: 'azure' });
  const requests = mockProviderResponses(
    providerError(429, 'credit_balance_exhausted', 'Credit balance exhausted'),
    successResponse(),
  );

  await expect(client.generate(request)).resolves.toEqual(intent);
  expect(requests).toEqual([openAiRequest, azureRequest]);
});

test('surfaces an authentication error without calling the fallback', async () => {
  const client = createClient({ ...openAiEnv, ...azureEnv, LLM_FALLBACK_PROVIDER: 'azure' });
  const requests = mockProviderResponses(providerError(401, 'invalid_api_key', 'Invalid API key'));

  await expect(client.generate(request)).rejects.toMatchObject({ statusCode: 401 });
  expect(requests).toEqual([openAiRequest]);
});

test('stops after a model refusal without calling the fallback', async () => {
  const client = createClient({ ...openAiEnv, ...azureEnv, LLM_FALLBACK_PROVIDER: 'azure' });
  const refusal = providerResponse({ type: 'refusal', refusal: 'The model declined this request.' });
  const requests = mockProviderResponses(refusal);

  await expect(client.generate(request)).rejects.toMatchObject({ name: 'LlmRefusalError' });
  expect(requests).toEqual([openAiRequest]);
});
