import { expect, test } from 'vitest';
import { ShipmentValidator } from '../dist/shipments/shipment-validator.js';

const validator = new ShipmentValidator();
const completeShipment = {
  transportMode: 'air',
  origin: 'OSL',
  destination: 'YUL',
  totalWeight: { value: 346.5, unit: 'lb', source: 'Gross weight 346.5 lb' },
  dimensions: { length: 111, width: 72, height: 54, unit: 'cm', source: '111 x 72 x 54 cm' },
};

test('prepares a pricing request from numeric strings and unit aliases', () => {
  const raw = {
    ...completeShipment,
    totalWeight: { value: '346.5', unit: ' LBS. ', source: 'Gross weight 346.5 lbs' },
    dimensions: { length: '111', width: 72, height: '54', unit: 'centimetres', source: '111 x 72 x 54 centimetres' },
  };
  const original = structuredClone(raw);

  const result = validator.validate(validator.normalizeExtraction(raw));

  expect(result).toEqual({
    pricingRequest: {
      transportMode: 'air',
      origin: 'OSL',
      destination: 'YUL',
      totalWeight: { value: 346.5, unit: 'lb' },
      dimensions: { length: 111, width: 72, height: 54, unit: 'cm' },
    },
  });
  expect(raw).toEqual(original);
});

test('asks for the units when weight and dimension units are swapped', () => {
  const raw = {
    ...completeShipment,
    totalWeight: { ...completeShipment.totalWeight, unit: 'cm' },
    dimensions: { ...completeShipment.dimensions, unit: 'kg' },
  };

  const result = validator.validate(validator.normalizeExtraction(raw));

  expect(result).toEqual({
    issues: [
      { type: 'missing_details', message: 'Unit of the stated total shipment weight' },
      { type: 'missing_details', message: 'Unit of the stated package dimensions' },
    ],
  });
});

test('collects missing details for an incomplete route and unusable measurements', () => {
  const raw = {
    ...completeShipment,
    destination: null,
    totalWeight: { ...completeShipment.totalWeight, value: 0 },
    dimensions: { ...completeShipment.dimensions, height: null },
  };

  const result = validator.validate(validator.normalizeExtraction(raw));

  expect(result).toEqual({
    issues: [
      { type: 'missing_details', message: 'Destination of the shipment' },
      { type: 'missing_details', message: 'Total shipment weight with its unit' },
      { type: 'missing_details', message: 'Package length, width, and height with their unit' },
    ],
  });
});

test('flags an unsupported mode even when the shipment details are complete', () => {
  const raw = { ...completeShipment, transportMode: 'road' };

  const result = validator.validate(validator.normalizeExtraction(raw));

  expect(result).toEqual({
    issues: [
      { type: 'unsupported', message: 'Requested transport mode: road. The demo supports air freight.' },
    ],
  });
});
