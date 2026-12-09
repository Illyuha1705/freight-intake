# Freight Quote Intake

A NestJS backend for turning freight quote emails into actionable shipment requests. In the current demo, the worker reads seeded emails from PostgreSQL and uses OpenAI or Azure OpenAI to classify them, extract shipment details, and draft messages about issues. See the [business workflow](BUSINESS_WORKFLOW.md) for the full scope and expected outcomes.

## Run the demo

Create an [OpenAI API key](https://platform.openai.com/api-keys) and put it in `OPENAI_API_KEY` in your local `.env`. Use `.env.example` as a starting point. From the repository root, start Nest and a fresh PostgreSQL database.

```sh
docker compose up --build
```

Compose applies the initial migration. The seed creates `quotes@example.test` and adds two emails to it the first time it runs. The seed stores each complete email as a `Buffer` in `inbound_emails.source` (`bytea`). At startup, Nest processes the pending emails. Look for `mail_intake_result` with these expected outcomes.

| Subject | Expected outcome | Model calls |
| --- | --- | --- |
| Air freight quote | `quote_request` and `ready_for_pricing` | 2 |
| Tomorrow's meeting | `ignore_unrelated` | 1 |

A freight request with missing details or an explicitly unsupported mode adds a third call to draft a message. A ready shipment produces a validated `pricingRequest` for a downstream rate or route lookup. For issues, `EmailService` simulates delivery and logs `mock_email_send`. PostgreSQL stores the result and its pricing request or draft in `inbound_emails.result`. The sender is the recipient for missing details. An unsupported mode takes priority and routes the draft to the coordinator.

The app emits JSON logs with an `emailId` from PostgreSQL. Filter by that ID to follow one email through classification, LLM calls, validation, simulated delivery, and its stored outcome.

```sh
docker compose logs app | grep -F '"emailId":"1"'
```

`mail_intake_attempt` starts each processing attempt. For each provider call, find `llm_attempt` followed by `llm_completed` or `llm_failed`, with the stage, provider, and elapsed time on completion or failure. A fallback adds an `llm_fallback` event. In `llm_completed`, `rawOutput` shows the model's decoded JSON before backend processing. Use `schema` to distinguish the classification, shipment extraction, and draft. `shipment_validated` records the outcome and all issues before the drafting call. `mock_email_send` records the selected recipient role and the finished draft. `mail_intake_result` confirms the result was saved and includes its human-readable `summary`. `mail_intake_failed` records a failed attempt.

To inspect the stored message and result, run this from the repository root.

```sh
docker compose exec postgres psql -U freight -d freight_intake \
  -c 'SELECT e.id, m.email, octet_length(e.source) AS bytes,
             e.processed_at, e.result
      FROM inbound_emails e JOIN mailboxes m ON m.id = e.mailbox_id ORDER BY e.id;'
```

The worker reads emails whose `processed_at` is empty and saves the result and processing timestamp by email ID. To replay an example, replace `1` below with the ID from the previous query. The next worker cycle picks it up.

```sh
docker compose exec postgres psql -U freight -d freight_intake \
  -c "UPDATE inbound_emails SET processed_at = NULL, result = NULL WHERE id = 1;"
```

The worker waits 30 seconds after each completed cycle before checking PostgreSQL again. If classification or extraction fails, its row stays pending for a later cycle. If the drafting call fails, the backend uses a short message built from the verified issues. The health endpoint is at `http://localhost:3000/health`. Stop the demo with `docker compose down`.

## Run Nest locally

Use Node.js 24 and npm. Set `DATABASE_URL` and `OPENAI_API_KEY` in `.env`, or configure Azure below.

```sh
npm ci
npm run build
npm run db:migrate
npm run db:seed
npm run start:dev
```

With an empty `DATABASE_URL`, Nest can serve `GET /health` by itself.

## Unit tests

```sh
npm run test:unit
```

Vitest runs these tests locally. They cover measurement normalization, incomplete shipment details, and routing an unsupported request to the coordinator. The LLM client tests simulate HTTP responses to check model selection, provider fallback, and when calls stop.

## Online fixture tests

The [online Vitest cases](tests/llm) passes raw [EML fixtures](tests/fixtures) to the production intake service. It uses the provider and model configured in `.env`. The runner compares the structured result to the matching `.expected.json` and verifies which model steps completed. It checks that the source evidence and draft contain text, so variations in the wording can pass.

Run the first two examples together with an explicit command.

```sh
npm run test:llm -- relevant unrelated
```

This makes three model calls when no fallback is needed. Run all four scenarios with `npm run test:llm`, or select `missing-details` and `unsupported` by name. The runner works with in-memory email fixtures and needs only the configured provider.

## Database entities, migrations, and seed

TypeORM maps the tables to the classes in [`src/database/entities`](src/database/entities).

| Entity | Table | Contents |
| --- | --- | --- |
| `Mailbox` | `mailboxes` | The ID and email address of each mailbox. |
| `InboundEmail` | `inbound_emails` | The mailbox ID, raw message, processing timestamp, and result. |

`npm run db:migrate` applies pending [TypeORM migrations](src/database/migrations) and records them in `migrations`.

`CreateMailTables` creates the empty `mailboxes` and `inbound_emails` tables with a foreign key between them. The seed populates the tables after the migration runs.

Repositories and the [demo seed](src/database/seeds/demo-email.seed.ts) execute parameterized PostgreSQL queries through TypeORM. For schema changes, migrations use TypeORM's `QueryRunner` methods.

After an entity change, run `npm run build` and `npm run db:generate -- src/database/migrations/ChangeName` to generate a migration against the database in `DATABASE_URL`.

## Configure the LLM provider

OpenAI is the default provider for local runs and Compose. Choose `azure` or `openai` in `.env` and restart Nest to use the corresponding Vercel AI SDK adapter.

| Provider | Required variables |
| --- | --- |
| `azure` | `AZURE_OPENAI_BASE_URL`, `AZURE_OPENAI_DEPLOYMENT`, `AZURE_OPENAI_API_KEY` |
| `openai` | `OPENAI_API_KEY` |

For Azure, use the resource's OpenAI v1 URL, such as `https://your-resource.openai.azure.com/openai/v1`, and the name of a deployment that supports structured output via the Responses API. For direct OpenAI, `OPENAI_MODEL` defaults to `gpt-6-luna`. An override must support structured output via the Responses API.

With both providers configured, set `LLM_PROVIDER=azure` and `LLM_FALLBACK_PROVIDER=openai` to try Azure first. The optional fallback gets one attempt after a timeout, a retryable API failure, or a structured output error during the LLM call. Shipment validation runs after the raw extraction event. The logs show `llm_attempt` and `llm_fallback` with provider names and the schema name.
