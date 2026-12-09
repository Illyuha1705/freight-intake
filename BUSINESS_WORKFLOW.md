# Freight Quote Intake

## Business case

A freight desk receives customer emails asking to ship cargo or get a quote. The demo starts with two plain-text emails seeded in PostgreSQL. One asks for an air freight quote and the other asks to reschedule a meeting. The agent reads each stored message and its sender address. It prepares a complete air freight request for pricing or saves a draft for the sender or coordinator.

Classification covers any freight mode. The demo prepares air freight requests for the pricing step and stores the route as stated in the email. An explicitly different transport mode goes to the coordinator.

## Sequential LLM calls

1. **Classify the email.** Return one value in `intent`. Use `quote_request` for a request to ship freight or get a freight quote, regardless of transport mode or missing details. Use `ignore_unrelated` for other emails and stop processing.
2. **Extract shipment facts.** For `quote_request`, extract the origin, destination, total weight, and package dimensions. Capture the transport mode if explicitly stated. Keep the original route wording and the source phrases for measurements. Use null for missing facts. The extraction schema lists weight and dimension units separately. The backend checks for a route, positive measurements, and present units. A complete request within the supported scope returns `ready_for_pricing` with a validated `pricingRequest` for a future rate or route lookup.
3. **Explain the issues.** Log the full issue list from the backend and give it to the model. The model writes a short clarification draft for the sender or a review draft for the coordinator, covering each issue. The backend selects the recipient before drafting. The mock sender logs the finished draft and recipient role, and the worker saves them with the outcome.

`QuoteIntakeService` uses `EmailParser` to read the stored EML, classifies the email, and passes the original shipment extraction to `QuoteProcessingService` in the `shipments` module. The shipment service normalizes and validates the details, collects issues, and selects the recipient before requesting a draft. Intake passes the draft to `EmailService` in the `emails` module, where the demo simulates delivery. The worker saves the result on the inbound email record in PostgreSQL.

## Required shipment details

| Field | What we need |
| --- | --- |
| Origin | Where the shipment starts. |
| Destination | Where the shipment goes. |
| Total weight | The total weight with its unit. |
| Package dimensions | Length, width, and height with a unit. |

## Issue types and routing

| Issue type | What triggers it | What the backend does |
| --- | --- | --- |
| `missing_details` | A required field or measurement unit is missing or unusable. | Save a clarification draft addressed to the original sender. |
| `unsupported` | The request asks for a service the system cannot handle, such as ocean freight in the air freight MVP. | Save the unsupported issue and a draft for the coordinator to review. This takes priority when the same request also has missing details. |

The backend saves structured JSON with the outcome, a human-readable `summary`, and any extracted facts, issues, and draft. The summary explains the result for the reviewer and also appears in the final log entry. Sender drafts include the original sender address. Coordinator drafts identify the coordinator role.

## Context for the model

Prompt templates live in [src/llm/templates](src/llm/templates). JSON response schemas live in [src/llm/schemas](src/llm/schemas).

- Each call combines the shared `assistant-instructions.md` with a task-specific Markdown prompt. It passes the current step's data as a separate input.
- Each call sends a JSON Schema to the provider to describe the expected response. TypeScript types come from `json-schema-to-ts`.
- The LLM client logs the decoded JSON for each completed call as `rawOutput`, with the `emailId` and response schema. It returns the same values for the backend services to process.
- Backend services read the fields they need when processing the result. The shipment service normalizes numeric strings and unit aliases, validates shipment details, and builds the pricing request. The repository saves the processed outcome as JSON in PostgreSQL.
- Use only facts stated for the shipment. Keep total weight distinct from weight per package and preserve the original measurement units.
- In the third round, use the issue list to explain the result. The backend owns issue types and routing.

Model fallback applies independently to provider calls. Backend processing happens after that fallback. If classification, extraction, or shipment normalization fails, the worker keeps the email pending. If explanation fails, use a template based on the verified issues.

## Acceptance examples

| Synthetic email | Expected result | LLM rounds without retries |
| --- | --- | --- |
| “Can we move tomorrow’s meeting to 10?” | `ignore_unrelated`. | 1 |
| “Please quote air freight from JFK to FRA. Shipment weight is 120 kg, dimensions are 80 × 60 × 50 cm.” | `quote_request` followed by `ready_for_pricing`. | 2 |
| “Please quote air freight from JFK to FRA. The package is 80 × 60 × 50 cm.” | `missing_details`. Draft a message to the sender asking for the total weight and its unit. | 3 |
| “Please quote ocean freight from New York to Rotterdam.” | `quote_request`, then `unsupported`. Save a draft for the coordinator that includes the unsupported mode and missing cargo details. | 3 |
