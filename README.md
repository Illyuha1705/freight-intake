# Freight Quote Intake

A NestJS backend for turning freight quote emails into actionable shipment requests. In the current demo, the worker reads seeded emails from PostgreSQL and classifies them using OpenAI or Azure OpenAI. See the [business workflow](BUSINESS_WORKFLOW.md) for the full scope and expected outcomes.

## Run the demo

Create an [OpenAI API key](https://platform.openai.com/api-keys) and put it in `OPENAI_API_KEY` in your local `.env`. Use `.env.example` as a starting point. From the repository root, start Nest and a fresh PostgreSQL database.

```sh
docker compose up --build
```

Compose applies the initial migration. The seed creates `quotes@example.test` and adds two emails to it the first time it runs. The seed stores each complete email as a `Buffer` in `inbound_emails.source` (`bytea`). At startup, Nest parses and classifies the pending emails. Look for `mail_intake_result` with these expected intents.

| Subject | Expected intent |
| --- | --- |
| Air freight quote | `quote_request` |
| Tomorrow's meeting | `ignore_unrelated` |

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

The worker waits 30 seconds after each completed cycle before checking PostgreSQL again. A failed model call leaves its row pending for a later cycle. The health endpoint is at `http://localhost:3000/health`. Stop the demo with `docker compose down`.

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

For Azure, use the resource's OpenAI v1 URL, such as `https://your-resource.openai.azure.com/openai/v1`, and the name of a deployment that supports structured output via the Responses API. For direct OpenAI, `OPENAI_MODEL` defaults to `gpt-4.1-mini`. An override must support structured output via the Responses API.

With both providers configured, set `LLM_PROVIDER=azure` and `LLM_FALLBACK_PROVIDER=openai` to try Azure first. The optional fallback gets one attempt after a timeout, a retryable API failure, or an invalid structured result. The logs show `llm_attempt` and `llm_fallback` with provider names and the schema name.
