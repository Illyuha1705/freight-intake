import { Injectable } from '@nestjs/common';
import type { DimensionUnit, ShipmentDetails, WeightUnit } from '../llm/schemas/shipment-details.schema.js';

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

export type ShipmentValidation =
  | { status: 'ready_for_pricing'; shipment: ShipmentDetails & PricingRequest; issues: [] }
  | { status: 'missing_details' | 'unsupported'; shipment: ShipmentDetails; issues: ShipmentIssue[] };

const decimalNumber = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

function normalizeNumber(value: unknown): number | null {
  const number = typeof value === 'string' && decimalNumber.test(value.trim()) ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
}

function readText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function normalizeTransportMode(value: unknown): ShipmentDetails['transportMode'] {
  switch (value) {
    case null:
    case undefined:
      return null;
    case 'air':
    case 'ocean':
    case 'road':
    case 'rail':
      return value;
    default:
      return 'other';
  }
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

function normalizeUnit<Unit extends string>(value: unknown, aliases: Record<Unit, readonly string[]>): Unit | null {
  if (typeof value !== 'string') {
    return null;
  }
  const input = value.trim().toLowerCase().replace(/\.$/, '');
  const units = Object.keys(aliases) as Unit[];
  return units.find((unit) => unit === input || aliases[unit].includes(input)) ?? null;
}

@Injectable()
export class ShipmentValidator {
  normalizeExtraction(output: unknown): ShipmentDetails {
    if (!isRecord(output)) {
      throw new Error('Shipment extraction must be an object');
    }

    const { transportMode, origin, destination, totalWeight, dimensions } = output;
    return {
      transportMode: normalizeTransportMode(transportMode),
      origin: readText(origin),
      destination: readText(destination),
      totalWeight: isRecord(totalWeight) ? {
        value: normalizeNumber(totalWeight.value),
        unit: normalizeUnit(totalWeight.unit, weightUnitAliases),
        source: readText(totalWeight.source) ?? '',
      } : null,
      dimensions: isRecord(dimensions) ? {
        length: normalizeNumber(dimensions.length),
        width: normalizeNumber(dimensions.width),
        height: normalizeNumber(dimensions.height),
        unit: normalizeUnit(dimensions.unit, dimensionUnitAliases),
        source: readText(dimensions.source) ?? '',
      } : null,
    };
  }

  validate(shipment: ShipmentDetails): ShipmentValidation {
    const { transportMode, origin, destination, totalWeight, dimensions } = shipment;
    const weight = totalWeight?.value;
    const weightUnit = totalWeight?.unit;
    const length = dimensions?.length;
    const width = dimensions?.width;
    const height = dimensions?.height;
    const dimensionUnit = dimensions?.unit;

    const supportedMode = transportMode === null || transportMode === 'air';
    const hasOrigin = typeof origin === 'string' && origin.trim().length > 0;
    const hasDestination = typeof destination === 'string' && destination.trim().length > 0;
    const hasWeight = typeof weight === 'number' && weight > 0;
    const hasDimensions =
      typeof length === 'number' && length > 0
      && typeof width === 'number' && width > 0
      && typeof height === 'number' && height > 0;

    if (supportedMode && hasOrigin && hasDestination && hasWeight && weightUnit && hasDimensions && dimensionUnit) {
      return {
        status: 'ready_for_pricing',
        issues: [],
        shipment: {
          transportMode,
          origin,
          destination,
          totalWeight: { value: weight, unit: weightUnit, source: totalWeight.source },
          dimensions: { length, width, height, unit: dimensionUnit, source: dimensions.source },
        },
      };
    }

    const issues: ShipmentIssue[] = [];
    if (!supportedMode) {
      issues.push({ type: 'unsupported', message: `Requested transport mode: ${transportMode}. The demo supports air freight.` });
    }
    if (!hasOrigin) {
      issues.push({ type: 'missing_details', message: 'Origin of the shipment' });
    }
    if (!hasDestination) {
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

    return { status: supportedMode ? 'missing_details' : 'unsupported', shipment, issues };
  }
}
