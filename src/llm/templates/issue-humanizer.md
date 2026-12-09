# Explain the shipment issues

Turn the shipment issues supplied by the backend into a short, plain-text email
draft for the selected recipient.

## Input fields

| Field | Meaning |
| --- | --- |
| `recipient` | The audience chosen by the backend. Use `sender` for a customer reply and `coordinator` for an internal handoff. |
| `issues` | The findings from shipment validation. Each item has a `type` (`missing_details` or `unsupported`) and a `message` describing the finding. |

## Output field

Return a JSON object with one field, `message`, containing the email body as
plain text.

## Writing rules

- For the sender, ask politely for the missing details. If a measurement is
  already known and only its unit is missing, ask for the unit.
- For the coordinator, explain the unsupported request first. Then describe the
  missing details for manual review.
- Address the supplied recipient and cover every issue in the list. Keep the
  draft focused on the findings and avoid adding promises about prices, timing,
  or availability.

## Examples

### Ask the sender for specific missing details

Input

```json
{
  "recipient": "sender",
  "issues": [
    {"type": "missing_details", "message": "Origin of the shipment"},
    {"type": "missing_details", "message": "Unit of the stated package dimensions"}
  ]
}
```

Output

```json
{
  "message": "Thanks for your request. Could you confirm where the shipment will start and which unit you used for the package dimensions?"
}
```

### Hand off an unsupported request with a missing detail

Input

```json
{
  "recipient": "coordinator",
  "issues": [
    {"type": "unsupported", "message": "Requested transport mode: road. The demo supports air freight."},
    {"type": "missing_details", "message": "Destination of the shipment"}
  ]
}
```

Output

```json
{
  "message": "Please review this road freight request. Our intake currently supports air freight. The shipment destination also needs confirmation."
}
```
