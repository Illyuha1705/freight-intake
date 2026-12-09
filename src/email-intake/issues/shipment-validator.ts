import { Injectable } from '@nestjs/common';
import type { ShipmentDetails } from '../extraction/shipment-details.schema.js';

export interface ShipmentIssue {
  type: 'missing_details' | 'unsupported';
  message: string;
}

@Injectable()
export class ShipmentValidator {
  validate(shipment: ShipmentDetails): ShipmentIssue[] {
    const { transportMode, origin, destination, totalWeight, dimensions } = shipment;
    const issues: ShipmentIssue[] = [];

    if (transportMode && transportMode !== 'air') {
      issues.push({ type: 'unsupported', message: `Requested transport mode: ${transportMode}. The demo supports air freight.` });
    }
    if (!origin?.trim()) {
      issues.push({ type: 'missing_details', message: 'Origin of the shipment' });
    }
    if (!destination?.trim()) {
      issues.push({ type: 'missing_details', message: 'Destination of the shipment' });
    }
    if (!totalWeight || (totalWeight.value ?? 0) <= 0) {
      issues.push({ type: 'missing_details', message: 'Total shipment weight with its unit' });
    } else if (!totalWeight.unit?.trim()) {
      issues.push({ type: 'missing_details', message: 'Unit of the stated total shipment weight' });
    }
    if (!dimensions || [dimensions.length, dimensions.width, dimensions.height].some((value) => (value ?? 0) <= 0)) {
      issues.push({ type: 'missing_details', message: 'Package length, width, and height with their unit' });
    } else if (!dimensions.unit?.trim()) {
      issues.push({ type: 'missing_details', message: 'Unit of the stated package dimensions' });
    }

    return issues;
  }
}
