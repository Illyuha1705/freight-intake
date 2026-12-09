import type { FromSchema, JSONSchema } from 'json-schema-to-ts';

const weightUnit = { type: ['string', 'null'], enum: ['g', 'kg', 'lb', 'oz', 't', null] } as const;
const dimensionUnit = { type: ['string', 'null'], enum: ['mm', 'cm', 'm', 'in', 'ft', null] } as const;

const measurementNumber = { type: ['number', 'null'] } as const;

export const shipmentDetailsSchema = {
  type: 'object',
  properties: {
    transportMode: { type: ['string', 'null'], enum: ['air', 'ocean', 'road', 'rail', 'other', null] },
    origin: { type: ['string', 'null'] },
    destination: { type: ['string', 'null'] },
    totalWeight: {
      anyOf: [
        {
          type: 'object',
          properties: {
            value: measurementNumber,
            unit: weightUnit,
            source: { type: 'string' },
          },
          required: ['value', 'unit', 'source'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
    dimensions: {
      anyOf: [
        {
          type: 'object',
          properties: {
            length: measurementNumber,
            width: measurementNumber,
            height: measurementNumber,
            unit: dimensionUnit,
            source: { type: 'string' },
          },
          required: ['length', 'width', 'height', 'unit', 'source'],
          additionalProperties: false,
        },
        { type: 'null' },
      ],
    },
  },
  required: ['transportMode', 'origin', 'destination', 'totalWeight', 'dimensions'],
  additionalProperties: false,
} as const satisfies JSONSchema;

export type ShipmentDetails = FromSchema<typeof shipmentDetailsSchema>;
export type WeightUnit = NonNullable<FromSchema<typeof weightUnit>>;
export type DimensionUnit = NonNullable<FromSchema<typeof dimensionUnit>>;
