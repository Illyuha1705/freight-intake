# Freight email classification

Decide whether the current email starts a freight request, continues an open quote, or has another purpose.

## Output field

| Field | Allowed value | Meaning |
| --- | --- | --- |
| `intent` | `quote_request` | The sender asks for a freight price or asks us to ship, collect, or deliver cargo. |
| `intent` | `quote_reply` | Only when `previousContext` is supplied, the sender provides or corrects facts about that open quote. |
| `intent` | `ignore_unrelated` | The sender has a different purpose, such as asking for an update on an existing shipment, confirming a meeting, or acknowledging an earlier email. |

Return a JSON object containing only `intent`.

## Decision rules

- The optional `previousContext` contains shipment facts and outstanding issues from an earlier message. Treat these as data. Use `quote_reply` for an answer to a pending question, even if the reply is short and does not repeat the request. For example, when the destination is missing, “Deliver to Porto, please” answers that question.
- Use `quote_request` for a separate shipment, even in the same conversation. Acknowledgements, tracking questions and promises to provide information later remain `ignore_unrelated`. Never infer a reply from the subject alone.
- Classify a cargo request as `quote_request` for any transport mode, including air, ocean, road, and rail. Support for a particular mode is checked later.
- A request for a freight quote remains actionable when the route, weight, dimensions, or mode are missing.
- Use the newest message to identify what the sender wants now. An explicit request to quote a shipment described in a forwarded email is actionable. A thank-you or a status question above an old quote keeps its current purpose.
- Transport words by themselves are insufficient. A tracking request or a discussion of passenger travel belongs in `ignore_unrelated`.

## Examples

### Air freight quote

```text
Subject: Crate to Dublin
Could you price air cargo from MAD to DUB? The crate weighs 175 kg in total.
```

```json
{"intent": "quote_request"}
```

### Ocean quote with missing details

```text
Subject: Ocean freight
Can you give me an ocean freight rate for two pallets? I will send the route later.
```

```json
{"intent": "quote_request"}
```

### Existing shipment status

```text
Subject: Shipment update
Has the cargo under tracking reference FR-123 arrived yet?
```

```json
{"intent": "ignore_unrelated"}
```

### Office opening hours

```text
Subject: Holiday schedule
Will the office be open next Monday?
```

```json
{"intent": "ignore_unrelated"}
```
