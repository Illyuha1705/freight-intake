# How one freight email becomes a decision

A quote desk needs a complete shipment before it can request a rate. A missing weight can mean two different things. The model may have overlooked a number in the email, or the sender may have left it out. The validator reports the same issue in both cases. The agent can check the original email before choosing what to do.

## What reaches the agent

The [worker](src/email-intake/worker/email-intake.worker.ts) reads up to 20 pending rows in ID order, processes them one at a time and waits 30 seconds after each poll. Intake treats a null email source as an oversized message and skips it. It also skips messages with no sender, no usable subject or body, or more than 32,000 characters of trimmed subject and body combined.

The [classifier](src/email-intake/classification/email-classifier.ts) returns `ignore_unrelated` or `quote_request`. When an open quote matches the sender, it can also return `quote_reply`. A meeting request stops here. A freight request enters the agent even when its transport mode is unsupported or the details are incomplete.

The agent receives the [instructions](src/llm/templates/freight-intake-agent.md), tool definitions and a separate user message containing the subject and body. A reply also includes `previousContext`. The backend keeps the sender address and email ID for routing and logs.

## Example 1 — the model missed a stated weight

The [offline replay](README.md#watch-the-agent-work-offline) starts with this user message.

```json
{
  "subject": "Air quote HEL to VIE",
  "body": "One crate, 73 x 58 x 40 cm. Gross weight 134 kg."
}
```

**Step 1.** The model calls `validate_shipment`. These are its decoded arguments, visible in `agent_tool_call.rawOutput`. The [input schema](src/llm/schemas/shipment-details.schema.ts) requires all five fields and allows unknown values to be `null`.

```json
{
  "transportMode": "air",
  "origin": "HEL",
  "destination": "VIE",
  "totalWeight": null,
  "dimensions": { "length": 73, "width": 58, "height": 40, "unit": "cm", "source": "73 x 58 x 40 cm" }
}
```

The [validator](src/shipments/shipment-validator.ts) checks those arguments. It cannot tell whether the weight appears in the original text. The SDK includes this tool result in the next model request.

```json
{
  "status": "missing_details",
  "issues": [{ "type": "missing_details", "message": "Total shipment weight with its unit" }]
}
```

**Step 2.** The model sees the original email and the issue together. In this example it finds “134 kg” and calls `validate_shipment` again with the entire shipment. Only this field changes.

```json
{ "totalWeight": { "value": 134, "unit": "kg", "source": "134 kg" } }
```

Validation now returns `{"status":"ready_for_pricing","issues":[]}`. The [run state](src/agent/agent-run-state.ts) holds the latest normalized shipment. Both validations used the same email.

**Step 3.** The model calls `create_pricing_request` with `{}`. The backend uses the validated facts to build the following `pricingRequest`. The loop stops as soon as this action succeeds.

```json
{
  "transportMode": "air",
  "origin": "HEL",
  "destination": "VIE",
  "totalWeight": { "value": 134, "unit": "kg" },
  "dimensions": { "length": 73, "width": 58, "height": 40, "unit": "cm" }
}
```

## Example 2 — the sender omitted the weight

Keep the subject and shorten the body to “One crate, 73 x 58 x 40 cm.” Validation returns the same missing-weight issue. This time the model tries to create a pricing request anyway.

```sh
SHOW_AGENT_TRACE=1 npm run test:unit -- tests/freight-intake-agent.test.ts -t "recover from a rejected action"
```

The pricing tool rejects the attempt with “Pricing requires a complete, supported shipment”. The SDK passes that error back to the model. The next call requests a clarification draft. The `steps` in `agent_run_trace` show both attempts.

```json
[
  { "step": 1, "tool": "validate_shipment", "outcome": "missing_details" },
  { "step": 2, "tool": "create_pricing_request", "outcome": "rejected" },
  { "step": 3, "tool": "draft_customer_reply", "outcome": "success" }
]
```

The final tool uses the sender address from the parsed email. In the app, a separate structured call gets only the recipient role and the verified issues to write the draft. If that call fails, a template lists the same issues. The replay supplies a fixed draft and returns this `handoff`.

```json
{
  "recipient": "sender",
  "email": "shipper@example.test",
  "draft": "Please confirm the weight."
}
```

Both [replays](tests/freight-intake-agent.test.ts) script the model responses to demonstrate backend behavior. A live model can still overlook or misread a fact. Validation checks the supplied values and units, and cannot prove that every field matches the source text.

## Continuing an open quote

Each email has its own row in `inbound_emails`. The mailbox integration supplies a stable `thread_id`, which the demo sets directly. Existing rows with a null thread ID stay independent. Matching does not rely on subject lines or a sender address alone.

The [repository](src/email-intake/storage/inbound-email.repository.ts) makes only the first pending email in each thread eligible per poll. Later replies wait while the worker retries that email. The worker reads the most recent earlier quote result in the same mailbox and thread, skipping unrelated messages and terminal failures. A completed or escalated quote closes the previous context.

If that result has `missing_details` and its draft recipient matches the parsed sender, the classifier receives the current email plus the saved shipment and issues. Here is the input for the [weight reply](tests/fixtures/weight-reply.eml) following the [incomplete quote](tests/fixtures/missing-details.eml).

```json
{
  "subject": "Re: Air freight quote without weight",
  "body": "Sure, it's 500 kg.",
  "previousContext": {
    "shipment": {
      "transportMode": "air",
      "origin": "JFK",
      "destination": "FRA",
      "totalWeight": null,
      "dimensions": { "length": 80, "width": 60, "height": 50, "unit": "cm", "source": "Package dimensions: 80 x 60 x 50 cm" }
    },
    "issues": [{ "type": "missing_details", "message": "Total shipment weight with its unit" }]
  }
}
```

| Classification | What happens next |
| --- | --- |
| `quote_reply` | The agent receives the same input and revalidates the complete shipment with the new weight. |
| `quote_request` | The agent starts a separate shipment using only the current subject and body. |
| `ignore_unrelated` | The worker saves the decision and leaves the open quote available. |

The `email_classified` event records the distinction between a reply and a new request. Both produce a stored `quote_request` result. In this example the first row keeps `missing_details` and the reply gets `ready_for_pricing` with 500 kg. Later emails cannot reopen the older draft by accident.

## Which actions can succeed

The [tools](src/agent/freight-intake.tools.ts) take a complete shipment for validation and `{}` for each final action. [QuoteProcessingService](src/shipments/quote-processing.service.ts) checks the action against the latest validation.

| Latest status | Allowed final tool | Result |
| --- | --- | --- |
| `ready_for_pricing` | `create_pricing_request` | Build pricing JSON for an external system. |
| `missing_details` | `draft_customer_reply` | Prepare a draft asking the sender for the missing facts. |
| `unsupported` | `escalate_to_coordinator` | Prepare a coordinator draft covering the mode and any other issues. |

- Pricing requires an origin, a destination, a positive total weight with a unit, and one set of positive package dimensions with a unit. The validator normalizes numeric strings and unit aliases. The model should preserve source phrases and avoid treating per-package weight as the shipment total.
- An unstated mode stays `null` and is eligible for pricing. An explicit mode other than air takes priority over missing details. For example, [this ocean request](tests/fixtures/unsupported.eml) lacks weight and dimensions. Its [saved result](tests/fixtures/unsupported.expected.json) lists all three issues and routes the draft to the coordinator.
- A final action requires successful validation. A malformed correction clears the previous validation. The backend blocks duplicate final actions during the same run.

## Where a run ends

One agent step is one model response, including the tool calls it requests. Revalidating or recovering from a rejected action consumes another step. The classifier and the draft writer run outside this count. The SDK has automatic retries disabled. Each provider attempt has a five-step limit and a 60-second timeout.

If no action succeeds, the agent fails. A retryable API error can start a fresh attempt on a configured fallback provider with independent validation and step history. Hitting the step limit alone does not trigger fallback.

On success, intake simulates delivery for drafts and the worker saves the result and processing time. Tool history appears in logs and stays local to that run.

## When processing fails

The worker counts each attempt in PostgreSQL before processing the email. A temporary failure leaves the row pending until the next poll. The limit is three attempts per email, including the first. If the worker restarts after consuming the last attempt, it can still record the failure without another model call.

| Failure reason | When the worker stops |
| --- | --- |
| `model_refusal` | The classifier or agent explicitly declines the request. |
| `provider_error` | The provider reports a non-retryable error, such as invalid credentials. |
| `attempt_limit` | The third attempt fails or ends without saving a result. |

The worker stores `status: failed`, the reason and a human-readable summary in `result` and sets `processed_at`. Later replies can proceed. A drafting failure still uses the verified issues to produce a template draft.
