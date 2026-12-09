import { Injectable } from '@nestjs/common';
import { outputValidator } from '../llm/output-validator.js';
import { shipmentDetailsSchema, type DimensionUnit, type ShipmentDetails, type WeightUnit } from './shipment-details.schema.js';

export interface ShipmentIssue {
  type: 'missing_details' | 'unsupported';
  message: string;
}

export interface PricingRequest {
  transportMode: 'air' | null;
  origin: string;
  destination: string;
  totalWeight: { value: number; unit: WeightUnit };
  dimensions: { length: number; width: number; height: number; unit: DimensionUnit };
}

type ShipmentValidation = { pricingRequest: PricingRequest } | { issues: ShipmentIssue[] };

const validateShipmentDetails = outputValidator.compile<ShipmentDetails>(shipmentDetailsSchema);
const decimalNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function normalizeNumber(value: unknown): unknown {
  if (typeof value === 'string' && decimalNumber.test(value.trim())) {
    return Number(value);
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const weightUnitAliases = {
  g: ['gram', 'grams'],
  kg: ['kgs', 'kilogram', 'kilograms'],
  lb: ['lbs', 'pound', 'pounds'],
  oz: ['ounce', 'ounces'],
  t: ['tonne', 'tonnes', 'metric ton', 'metric tons'],
} satisfies Record<WeightUnit, readonly string[]>;

const dimensionUnitAliases = {
  mm: ['millimeter', 'millimeters', 'millimetre', 'millimetres'],
  cm: ['centimeter', 'centimeters', 'centimetre', 'centimetres'],
  m: ['meter', 'meters', 'metre', 'metres'],
  in: ['inch', 'inches', '"', '″'],
  ft: ['foot', 'feet', "'", '′'],
} satisfies Record<DimensionUnit, readonly string[]>;

function normalizeUnit<Unit extends string>(value: unknown, aliases: Record<Unit, readonly string[]>): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  const input = value.trim().toLowerCase().replace(/\.$/, '');
  const units = Object.keys(aliases) as Unit[];
  return units.find((unit) => unit === input || aliases[unit].includes(input)) ?? null;
}

@Injectable()
export class ShipmentValidator {
  parseExtraction(output: unknown): ShipmentDetails {
    let normalized = output;
    if (isRecord(output)) {
      const { totalWeight, dimensions } = output;
      normalized = {
        ...output,
        totalWeight: isRecord(totalWeight) ? {
          ...totalWeight,
          value: normalizeNumber(totalWeight.value),
          unit: normalizeUnit(totalWeight.unit, weightUnitAliases),
        } : totalWeight,
        dimensions: isRecord(dimensions) ? {
          ...dimensions,
          length: normalizeNumber(dimensions.length),
          width: normalizeNumber(dimensions.width),
          height: normalizeNumber(dimensions.height),
          unit: normalizeUnit(dimensions.unit, dimensionUnitAliases),
        } : dimensions,
      };
    }

    if (!validateShipmentDetails(normalized)) {
      throw new Error('Invalid shipment details');
    }
    return normalized;
  }

  validate(shipment: ShipmentDetails): ShipmentValidation {
    const { transportMode, totalWeight, dimensions } = shipment;
    const origin = shipment.origin?.trim();
    const destination = shipment.destination?.trim();
    const weight = totalWeight?.value;
    const weightUnit = totalWeight?.unit;
    const length = dimensions?.length;
    const width = dimensions?.width;
    const height = dimensions?.height;
    const dimensionUnit = dimensions?.unit;

    const supportedMode = transportMode === null || transportMode === 'air';
    const hasWeight = typeof weight === 'number' && weight > 0;
    const hasDimensions =
      typeof length === 'number' && length > 0
      && typeof width === 'number' && width > 0
      && typeof height === 'number' && height > 0;

    if (supportedMode && origin && destination && hasWeight && weightUnit && hasDimensions && dimensionUnit) {
      return {
        pricingRequest: {
          transportMode,
          origin,
          destination,
          totalWeight: { value: weight, unit: weightUnit },
          dimensions: { length, width, height, unit: dimensionUnit },
        },
      };
    }

    const issues: ShipmentIssue[] = [];
    if (!supportedMode) {
      issues.push({ type: 'unsupported', message: `Requested transport mode: ${transportMode}. The demo supports air freight.` });
    }
    if (!origin) {
      issues.push({ type: 'missing_details', message: 'Origin of the shipment' });
    }
    if (!destination) {
      issues.push({ type: 'missing_details', message: 'Destination of the shipment' });
    }
    if (!hasWeight) {
      issues.push({ type: 'missing_details', message: 'Total shipment weight with its unit' });
    } else if (!weightUnit) {
      issues.push({ type: 'missing_details', message: 'Unit of the stated total shipment weight' });
    }
    if (!hasDimensions) {
      issues.push({ type: 'missing_details', message: 'Package length, width, and height with their unit' });
    } else if (!dimensionUnit) {
      issues.push({ type: 'missing_details', message: 'Unit of the stated package dimensions' });
    }

    return { issues };
  }
}
