import { Injectable } from '@nestjs/common';
import type { ShipmentDetails } from '../llm/schemas/shipment-details.schema.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import { ShipmentValidator, type PricingRequest, type ShipmentIssue } from './shipment-validator.js';

export type EmailHandoff =
  | { recipient: 'sender'; email: string; draft: string }
  | { recipient: 'coordinator'; draft: string };

export type QuoteProcessingResult =
  | { status: 'ready_for_pricing'; shipment: ShipmentDetails; pricingRequest: PricingRequest }
  | {
    status: 'missing_details' | 'unsupported';
    shipment: ShipmentDetails;
    issues: ShipmentIssue[];
    handoff: EmailHandoff;
  };

@Injectable()
export class QuoteProcessingService {
  constructor(
    private readonly validator: ShipmentValidator,
    private readonly humanizer: IssueHumanizer,
  ) {}

  async process(rawExtraction: unknown, sender: string): Promise<QuoteProcessingResult> {
    const shipment = this.validator.normalizeExtraction(rawExtraction);
    const validation = this.validator.validate(shipment);
    if ('pricingRequest' in validation) {
      return { status: 'ready_for_pricing', shipment, pricingRequest: validation.pricingRequest };
    }

    const { issues } = validation;

    const unsupported = issues.some(({ type }) => type === 'unsupported');
    const recipient = unsupported ? 'coordinator' : 'sender';
    const draft = await this.humanizer.humanize(recipient, issues);
    const handoff: EmailHandoff = recipient === 'sender' ? { recipient, email: sender, draft } : { recipient, draft };
    return {
      status: unsupported ? 'unsupported' : 'missing_details',
      shipment,
      issues,
      handoff,
    };
  }
}
