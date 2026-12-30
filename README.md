# Freight Quote Intake

Freight desks receive quote requests by email. A coordinator has to identify new requests, copy shipment details into a quoting system, and ask for missing information. Freight Quote Intake automates that first pass and leaves a record of the decision.

The NestJS worker reads a seeded PostgreSQL inbox. A classifier filters out unrelated messages. For each freight request, a Vercel AI SDK agent calls backend tools to validate the shipment and prepare a pricing request or a draft. The demo simulates email delivery. It never fetches rates or books cargo.

## Watch the agent work offline

Use Node.js 24 and npm. This replay uses scripted model responses and runs the actual agent and shipment tools. It requires no API key, database, or Docker.

```sh
npm ci
SHOW_AGENT_TRACE=1 npm run test:unit -- tests/freight-intake-agent.test.ts -t "uses corrected facts"
```

The email says “Gross weight 134 kg.” The first tool call misses that detail. Look for `agent_run_trace` in the JSON logs. Its `message` shows how the agent corrects the omission using the same email.

```json
{
  "event": "agent_run_trace",
  "emailId": "42",
  "provider": "openai",
  "steps": [
    { "step": 1, "tool": "validate_shipment", "outcome": "missing_details" },
    { "step": 2, "tool": "validate_shipment", "outcome": "ready_for_pricing" },
    { "step": 3, "tool": "create_pricing_request", "outcome": "success" }
  ],
  "outcome": "completed",
  "finalAction": "create_pricing_request",
  "status": "ready_for_pricing"
}
```

See [the tool inputs and a rejected pricing attempt](BUSINESS_WORKFLOW.md) for the difference between a missed fact and a fact the sender never supplied.

### Continue a quote across two emails

The [first email](tests/fixtures/missing-details.eml) gives the route and dimensions. The [reply](tests/fixtures/weight-reply.eml) says “Sure, it's 500 kg.” The worker retrieves the open quote, the classifier identifies a reply and a fresh agent validates the combined shipment. The two emails retain separate results.

Run this scenario offline with scripted responses and simulated storage.

```sh
npm run test:unit -- tests/email-intake-worker.test.ts -t "a weight reply"
```

See [how thread context is selected](BUSINESS_WORKFLOW.md#continuing-an-open-quote) for matching rules and the exact data sent to the model.

## Business cases

| Email | Result | Model calls on the direct path |
| --- | --- | --- |
| [Complete air shipment](tests/fixtures/relevant.eml) | `ready_for_pricing` with a validated `pricingRequest` | 3 |
| [Meeting request](tests/fixtures/unrelated.eml) | `ignore_unrelated` | 1 |
| [Missing weight](tests/fixtures/missing-details.eml) | `missing_details` with a clarification draft for the sender | 4 |
| [Ocean shipment](tests/fixtures/unsupported.eml) | `unsupported` with a review draft for the coordinator | 4 |

These counts assume one classification, one validation and one final action for quotes, plus one separate drafting call when needed. Unrelated email stops after classification. Corrections, rejected actions and provider fallback can add calls. The offline replay above starts after classification.

## Architecture

```mermaid
flowchart TD
    Inbox[(PostgreSQL inbox)] --> Intake[Read latest quote in thread and check email]
    Intake -->|Skipped| Save[(Save result and processed_at)]
    Intake -->|Email and eligible context| Classifier[Classify email]
    Classifier -->|Unrelated| Save
    Classifier -->|New request or reply| Agent[Agent chooses a tool]
    Agent -->|validate_shipment| Validate[Normalize and validate facts]
    Validate -->|Status and issues| Agent
    Agent -->|Final tool| Guard{Matches latest validation?}
    Guard -->|Rejected| Agent
    Guard -->|Ready| Pricing[Build pricing request]
    Guard -->|Missing or unsupported| Draft[Draft from verified issues]
    Draft --> Email[Simulate email delivery]
    Pricing --> Save
    Email --> Save
```

1. [QuoteIntakeService](src/email-intake/quote-intake.service.ts) parses the EML, checks the sender and content, and classifies the subject and body. A freight request can use any transport mode.
2. [FreightIntakeAgent](src/agent/freight-intake.agent.ts) creates a `ToolLoopAgent` and [tools](src/agent/freight-intake.tools.ts) for each provider attempt. The model supplies shipment facts as arguments to `validate_shipment`. It can correct an extraction after reading the validator's findings. See the [prompts](src/llm/templates) and [JSON schemas](src/llm/schemas).
3. [QuoteProcessingService](src/shipments/quote-processing.service.ts) enforces which action the latest validation allows. It builds the pricing JSON or asks [IssueHumanizer](src/shipments/issues/issue-humanizer.ts) to draft from the recipient role and verified issues. A successful final tool ends the loop without another model call to summarize it.
4. [EmailIntakeWorker](src/email-intake/worker/email-intake.worker.ts) saves the result in `inbound_emails.result` and sets `processed_at`. A reply can reuse the previous shipment and open issues. Each run has its own validation and tool history.

### Why I chose Vercel AI SDK

I chose Vercel AI SDK because its `ToolLoopAgent` fits the way I handle incomplete freight requests. It passes each tool result back to the model. When validation flags a missing weight, the agent can recheck the email and validate a value it overlooked, or draft a question if the sender left the weight out.

I use the same typed tools with OpenAI and Azure OpenAI. I keep validation, recipient selection and database writes in NestJS. I use the SDK’s step callbacks to record the trace shown above.

The number of model calls varies with each email. To control costs, I filter out unrelated messages before starting the agent and limit each run to five steps. The loop stops as soon as a final action succeeds.

## Run the demo with a live provider

The worker makes billable model calls as soon as it finds pending emails. With Docker Compose installed, copy the example configuration.

```sh
cp .env.example .env
```

Set `OPENAI_API_KEY` in `.env` using your [OpenAI API project key](https://platform.openai.com/api-keys), or use the Azure settings below. Then start the app and PostgreSQL.

```sh
docker compose up --build
```

Compose applies migrations and seeds the mailbox on its first run. The seeded inbox has one complete quote request and one meeting email. The API health check is at `http://localhost:3000/health`.

To add the optional two-email example in a separate demo mailbox, run the command below once. The running worker makes additional billable calls. Expect the reply on the next poll after the first email completes.

```sh
docker compose exec app npm run db:seed -- --thread
```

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

For Azure, use the resource's OpenAI v1 base URL, such as `https://your-resource.openai.azure.com/openai/v1`. Choose a model or deployment that supports structured outputs and tool calling on the Responses API. To enable fallback, configure both providers and set `LLM_FALLBACK_PROVIDER` to the other provider.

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

The [online Vitest cases](tests/llm) pass raw [EML fixtures](tests/fixtures) to the intake service and make billable calls with the provider configured in `.env`. They check the structured classification and draft responses, shipment tool arguments, final result and simulated delivery. Source phrases and drafts must contain text and may vary in wording.

Run all four scenarios with `npm run test:llm`, or select one by name such as `missing-details` or `unsupported`.

### Manual check with Docker Compose

1. Start the demo and check that `/health` responds.
2. Inspect the processed rows. The air freight email should have `ready_for_pricing`, and the meeting email should have `ignore_unrelated`.

   ```sh
   docker compose exec postgres psql -U freight -d freight_intake \
     -c "SELECT id, attempt_count, processed_at, result FROM inbound_emails ORDER BY id;"
   ```

3. Use the row ID to follow its decisions in the logs. Replace `1` with the chosen ID.

   ```sh
   docker compose logs app 2>&1 | grep -F '"emailId":"1"'
   ```

Read the JSON `message` field for the selected `emailId`. Use synthetic emails because the logs include shipment details and draft text.

| Event | What to check |
| --- | --- |
| `llm_attempt`, `llm_completed`, `llm_failed` | Provider, schema and decoded `rawOutput` or error for classification and drafting. |
| `email_classified` | The intent that determines whether the agent runs. |
| `agent_tool_call`, `shipment_validated` | Tool arguments before normalization, then the backend status and issues for each validation. |
| `agent_run_trace` | Tool outcomes for one provider attempt, with a final action and status or a failure reason. |
| `agent_fallback`, `llm_fallback` | Provider switch for the agent or a separate structured call. |
| `issue_message_template_used`, `mock_email_send` | Template fallback if drafting failed, then the simulated handoff. |
| `mail_intake_attempt`, `mail_intake_retry` | Worker attempt number and any error that leaves the email pending for the next poll. |
| `mail_intake_result`, `mail_intake_failed` | Saved result or terminal failure with a reason and summary. |
| `mail_intake_storage_failed` | The worker could not record an attempt or save an outcome. |

To replay a demo email, reset its attempt counter and saved result and wait for the next poll. This triggers new provider calls.

```sh
docker compose exec postgres psql -U freight -d freight_intake \
  -c "UPDATE inbound_emails SET attempt_count = 0, processed_at = NULL, result = NULL WHERE id = 1;"
```

Stop the demo with `docker compose down`.

## Example input and output

The [relevant email fixture](tests/fixtures/relevant.eml) asks for an air freight quote from JFK to FRA, with a total weight of 620 kg and package dimensions of 80 × 60 × 50 cm. The excerpt below shows the pricing request from the [expected output](tests/fixtures/relevant.expected.json).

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

- Intake checks for a stored message, a sender and usable content before calling the model. System instructions treat email text as data. Schema-guided generation and backend validation keep routing and shipment rules explicit.
- The agent allows up to five model steps and 60 seconds per provider attempt. A retryable provider API error can start one fresh run on the fallback. The classifier and draft writer have independent 20-second timeouts per attempt. If drafting fails, the backend uses a template based on the verified issues.
- The worker allows three processing attempts per email across polls, including the first attempt. It increments `attempt_count` in PostgreSQL before processing. Agent steps and provider fallback share that worker attempt. An explicit rejection by the classifier or agent, a non-retryable provider error, or an exhausted budget ends processing with `result.status = "failed"` and a timestamp in `processed_at`. The next reply becomes eligible on the next poll.
- PostgreSQL polling keeps the demo easy to run with one worker. Multiple workers would need exclusive claims and idempotent delivery.
- The demo tracks one open quote per mailbox and thread, with one set of package dimensions. The seed supplies `thread_id`. A mailbox integration would need to provide trusted thread and sender metadata.
- JSON logs allow local trace inspection by email ID. Long-term operations would need restricted log access, retention controls, and alerts for stalled work or provider failures.

## Real-world usage

**Not in production today.**

Potential users include a freight forwarder's quote desk triaging requests, an air-cargo coordinator reviewing incomplete shipment details, and a manufacturer's shipping team standardizing requests before handing them to a forwarder.

A production rollout would need scoped mailbox and rate-system access, secret management, access controls, monitoring for queue and model failures, and human approval before outbound delivery. Email and trace retention would follow the team's data protection and compliance requirements.
