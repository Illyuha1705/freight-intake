import { z } from 'zod';

const decimalNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
const measurementNumber = z.preprocess((value) => {
  if (typeof value === 'string' && decimalNumber.test(value.trim())) {
    return Number(value);
  }
  return value;
}, z.number().nullable());

const shipmentDetails = z.strictObject({
  transportMode: z.enum(['air', 'ocean', 'road', 'rail', 'other']).nullable(),
  origin: z.string().nullable(),
  destination: z.string().nullable(),
  totalWeight: z.strictObject({
    value: measurementNumber,
    unit: z.string().nullable(),
    source: z.string(),
  }).nullable(),
  dimensions: z.strictObject({
    length: measurementNumber,
    width: measurementNumber,
    height: measurementNumber,
    unit: z.string().nullable(),
    source: z.string(),
  }).nullable(),
});

export type ShipmentDetails = z.infer<typeof shipmentDetails>;

const { $schema: _schemaVersion, ...shipmentDetailsSchema } = z.toJSONSchema(shipmentDetails);
export { shipmentDetailsSchema };

export function parseShipmentDetails(output: unknown): ShipmentDetails {
  return shipmentDetails.parse(output);
}
