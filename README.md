# Freight Quote Intake

Freight desks receive quote requests by email. A coordinator has to identify new requests, copy shipment details into a quoting system, and ask for missing information. Freight Quote Intake automates that first pass and leaves a record of the decision.

The demo reads seeded emails from PostgreSQL. It classifies each message, extracts shipment facts when relevant, and prepares either an air-freight pricing request or a draft for the sender or coordinator. The workflow ends at that handoff. The demo uses a seeded inbox, a pricing-request JSON payload, and simulated email delivery.

## Business cases

| Case | Outcome | LLM calls without fallback |
| --- | --- | --- |
| Complete air shipment | `ready_for_pricing` with a validated `pricingRequest` | 2 |
| Unrelated email | `ignore_unrelated` | 1 |
| Shipment with missing information | `missing_details` with a clarification draft for the sender | 3 |
| Explicitly unsupported transport | `unsupported` with a review draft for the coordinator | 3 |

Classification accepts quote requests across transport modes. The backend handles the supported scope during validation. An unsupported request takes priority when the same email also lacks details. See [the business workflow](BUSINESS_WORKFLOW.md) for the field requirements and routing rules.

## Architecture

```mermaid
flowchart TD
    DB[(PostgreSQL inbox)] --> Worker[EmailIntakeWorker]
    Worker --> Parser[Parse the raw email]
    Parser --> Classifier[Classify the email]
    Classifier -->|Unrelated| Result[Build result and summary]
    Classifier -->|Quote request| Extractor[Extract shipment details]
    Extractor --> Validator[Normalize and validate shipment]
    Validator -->|Complete| Result
    Validator -->|Issues| Humanizer[Draft a response from the issue list]
    Humanizer --> Email[EmailService simulates delivery]
    Email --> Result
    Result --> DB
```

`QuoteIntakeService` and `QuoteProcessingService` form a custom NestJS orchestrator. The workflow has a small, fixed set of decisions, so explicit service calls make the sequence and routing easy to review and test. Its functions include the email classifier, shipment extractor, deterministic shipment validator, issue humanizer, and PostgreSQL repository. Nest dependency injection connects those services.

The Vercel AI SDK client sends Markdown instructions, step input, and a JSON Schema to OpenAI or Azure OpenAI. The backend reads the decoded response, normalizes measurements, checks required fields, selects the recipient, and builds the final summary. The worker saves the result in `inbound_emails.result` and sets `processed_at`. Prompts and schemas are in [templates](src/llm/templates) and [schemas](src/llm/schemas).

## Run the demo

With Docker Compose installed, copy the example configuration.

```sh
cp .env.example .env
```

Set `OPENAI_API_KEY` in `.env` using your [OpenAI API project key](https://platform.openai.com/api-keys), or use the Azure settings below. Then start the app and PostgreSQL.

```sh
docker compose up --build
```

Compose applies the migration and seeds the mailbox on its first run. The seeded inbox has one complete quote request and one meeting email. The API health check is at `http://localhost:3000/health`.

### Run Nest locally

Use Node.js 24, npm, and a reachable PostgreSQL database. Set `DATABASE_URL` and the provider credentials in `.env`. For example, the database URL can look like `postgres://freight:your-password@localhost:5432/freight_intake`.

```sh
npm ci
npm run build
npm run db:migrate
npm run db:seed
npm run start:dev
```

### Configure the LLM provider

| `LLM_PROVIDER` | Required settings | Model selection |
| --- | --- | --- |
| `openai` (default) | `OPENAI_API_KEY` | `OPENAI_MODEL` defaults to `gpt-6-luna` |
| `azure` | `AZURE_OPENAI_BASE_URL`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_DEPLOYMENT` | Set the Azure deployment name |

For Azure, use the resource's OpenAI v1 base URL, such as `https://your-resource.openai.azure.com/openai/v1`. Use a model or deployment with Structured Outputs support on the Responses API. When both providers are configured, `LLM_FALLBACK_PROVIDER` selects the second provider.

## Verify the workflow

### Unit tests

```sh
npm run test:unit
```

These Vitest tests run with local fixtures and mocked HTTP responses. They verify fixture schemas, measurement normalization, missing fields, routing priority, model selection, provider fallback, and refusal handling. The unit suite requires Node.js and the installed npm dependencies.

### Online integration tests

```sh
npm run test:llm -- relevant unrelated
```

The [online Vitest cases](tests/llm) pass raw [EML fixtures](tests/fixtures) to the production intake service and make live LLM calls with the provider configured in `.env`. They check each decoded model response against its JSON Schema and compare the final result with the corresponding `.expected.json` file. They also check step order and draft handoff. Source phrases and drafts must contain text and may vary in wording. The tests use in-memory emails and simulated delivery.

Run all four scenarios with `npm run test:llm`, or select one by name such as `missing-details` or `unsupported`. The two-scenario command makes three LLM calls without fallback.

### Manual check with Docker Compose

1. Start the demo and check that `/health` responds.
2. Inspect the processed rows. The air freight email should have `ready_for_pricing`, and the meeting email should have `ignore_unrelated`.

   ```sh
   docker compose exec postgres psql -U freight -d freight_intake \
     -c "SELECT id, processed_at, result FROM inbound_emails ORDER BY id;"
   ```

3. Use the row ID to follow its decisions in the logs. Replace `1` with the chosen ID.

   ```sh
   docker compose logs app 2>&1 | grep -F '"emailId":"1"'
   ```

The logs show the provider and schema for each LLM attempt. `llm_completed.rawOutput` holds the response before normalization. `shipment_validated` shows the issue list, `mock_email_send` shows the prepared draft, and `mail_intake_result` shows the final decision and human-readable summary. Failed attempts appear as `llm_failed` or `mail_intake_failed`.

To replay one email, reset its processing fields and wait for the next poll.

```sh
docker compose exec postgres psql -U freight -d freight_intake \
  -c "UPDATE inbound_emails SET processed_at = NULL, result = NULL WHERE id = 1;"
```

Stop the demo with `docker compose down`.

## Example input and output

The [relevant email fixture](tests/fixtures/relevant.eml) asks for an air freight quote from JFK to FRA, with a total weight of 620 kg and package dimensions of 80 × 60 × 50 cm. The [expected output](tests/fixtures/relevant.expected.json) includes:

```json
{
  "intent": "quote_request",
  "status": "ready_for_pricing",
  "summary": "The shipment details are complete and the request is ready for pricing.",
  "pricingRequest": {
    "transportMode": "air",
    "origin": "JFK",
    "destination": "FRA",
    "totalWeight": { "value": 620, "unit": "kg" },
    "dimensions": { "length": 80, "width": 60, "height": 50, "unit": "cm" }
  }
}
```

The [missing-details fixture](tests/fixtures/missing-details.eml) covers the clarification path, with its expected issue and sender role in [the matching output](tests/fixtures/missing-details.expected.json).

## Guardrails, trade-offs, and next steps

- The worker checks email size, sender and content before calling the model. System instructions treat email text as data. Schema-guided generation and backend validation keep routing and shipment rules explicit.
- Each provider attempt has a 20-second timeout. A configured fallback gets one attempt for eligible failures. Provider refusals end the call. The worker retries pending messages on later polls, and a failed drafting call uses a backend template based on the validated issues.
- PostgreSQL polling keeps the demo easy to run with one worker. A shared queue would need atomic claims, bounded retries, and a way to isolate persistent failures.
- Shipment processing uses one email and one set of package dimensions. An expanded workflow could add conversation state, multiple packages, and a connection to a pricing system.
- JSON logs allow local trace inspection by email ID. Long-term operations would need restricted log access, retention controls, and alerts for stalled work or provider failures.

## Real-world usage

**Not in production today.**

Potential users include a freight forwarder's quote desk triaging requests, an air-cargo coordinator reviewing incomplete shipment details, and a manufacturer's shipping team standardizing requests before handing them to a forwarder.

A production rollout would need scoped mailbox and rate-system access, secret management, access controls, monitoring for queue and model failures, and human approval before outbound delivery. Email and trace retention would follow the team's data protection and compliance requirements.
