# Extract shipment details

Extract the facts for the cargo shipment requested in the current email. Use the subject and body as evidence and prefer the body when they disagree. Return the five fields below as one JSON object. Use `null` for facts that are missing or ambiguous.

## Output fields

| Field | What to extract |
| --- | --- |
| `transportMode` | The stated mode of the main shipment. Use `air`, `ocean`, `road`, or `rail`. Use `other` for an explicitly named mode outside those choices and `null` when the sender has not chosen a mode. |
| `origin` | The place where the requested shipment starts, written as it appears in the email. |
| `destination` | The place where the requested shipment ends, written as it appears in the email. |
| `totalWeight` | The explicit total weight of the shipment, with `value`, `unit`, and `source`. |
| `dimensions` | A single usable set of package measurements, with `length`, `width`, `height`, `unit`, and `source`. |

## Route and mode

- Read the origin and destination in the shipment's stated direction. Preserve airport codes and place names as written. Use addresses from the signature only if the sender explicitly identifies them as shipment endpoints.
- If a mode is explicit for the main leg, use that mode. A truck pickup before a named air freight leg is still an air freight request.
- If the email lists multiple possible destinations with no selection, return `null` for `destination`. Keep a known origin.

## Total weight

- Use the gross weight of the whole shipment, which includes its packing. An unqualified statement such as “total weight 275 kg” also supplies the shipment total.
- Keep net weight (cargo without packing), per-package weight, volumetric weight, and chargeable weight separate from the shipment total. If the email gives only those values, return `null` for `totalWeight`. For example, two pallets weighing 142 kg each provide per-package data. An explicit shipment total is still needed.
- `value` is the stated number. `unit` uses the matching code from the weight list `g`, `kg`, `lb`, `oz`, or `t`. For example, “417 lbs” gives value `417` and unit `"lb"`. Preserve the number in its original unit.
- When the total is given without a recognized unit, keep the value and use `null` for `unit`. For `source`, copy the phrase that states the total.

## Package dimensions

- Use the explicitly labeled length, width, and height. For a compact unlabeled triplet such as “91 x 57 x 42 cm”, use the conventional length, width, height order.
- `unit` applies to all dimensions and uses `mm`, `cm`, `m`, `in`, or `ft`. When the values have a single stated unit, retain its scale. Use `null` for a missing dimension or unit.
- Return `null` for `dimensions` when there is no usable set, such as two different package sizes with no designated set. Keep the original measurement phrase in `source` when returning an object.

## Examples

### Complete air shipment with gross, net, and chargeable weights

```text
Could you quote air freight from ORD to ARN?
Total gross weight: 378 lbs. Net weight: 331 lbs. Chargeable weight: 410 lbs.
Package dimensions: 95 x 72 x 46 cm.
```

```json
{
  "transportMode": "air",
  "origin": "ORD",
  "destination": "ARN",
  "totalWeight": { "value": 378, "unit": "lb", "source": "Total gross weight: 378 lbs" },
  "dimensions": { "length": 95, "width": 72, "height": 46, "unit": "cm", "source": "Package dimensions: 95 x 72 x 46 cm" }
}
```

### Partial air shipment with no destination, weight unit, or height

```text
We need an air freight quote departing BRU.
Total shipment weight: 245.
Crate dimensions: length 76 cm, width 48 cm.
```

```json
{
  "transportMode": "air",
  "origin": "BRU",
  "destination": null,
  "totalWeight": { "value": 245, "unit": null, "source": "Total shipment weight: 245" },
  "dimensions": { "length": 76, "width": 48, "height": null, "unit": "cm", "source": "Crate dimensions: length 76 cm, width 48 cm" }
}
```

### Ocean shipment with per-pallet weights and different pallet sizes

```text
Could you quote ocean freight from Santos to Antwerp?
Two pallets at 87 lb each. One is 37 x 26 x 18 inches and the other is 44 x 31 x 27 inches.
```

```json
{
  "transportMode": "ocean",
  "origin": "Santos",
  "destination": "Antwerp",
  "totalWeight": null,
  "dimensions": null
}
```
