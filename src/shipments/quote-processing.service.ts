import { Injectable, Logger } from '@nestjs/common';
import type { EmailHandoff } from '../emails/email.service.js';
import type { ShipmentDetails } from '../llm/schemas/shipment-details.schema.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import { ShipmentValidator, type PricingRequest, type ShipmentIssue } from './shipment-validator.js';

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
  private readonly logger = new Logger(QuoteProcessingService.name);

  constructor(
    private readonly validator: ShipmentValidator,
    private readonly humanizer: IssueHumanizer,
  ) {}

  async process(rawExtraction: unknown, sender: string, emailId?: string): Promise<QuoteProcessingResult> {
    const shipment = this.validator.normalizeExtraction(rawExtraction);
    const validation = this.validator.validate(shipment);
    if ('pricingRequest' in validation) {
      this.logger.log({ event: 'shipment_validated', emailId, status: 'ready_for_pricing', issueCount: 0 });
      return { status: 'ready_for_pricing', shipment, pricingRequest: validation.pricingRequest };
    }

    const { issues } = validation;

    const unsupported = issues.some(({ type }) => type === 'unsupported');
    const status = unsupported ? 'unsupported' : 'missing_details';
    const recipient = unsupported ? 'coordinator' : 'sender';
    this.logger.log({ event: 'shipment_validated', emailId, status, issueCount: issues.length });
    const draft = await this.humanizer.humanize(recipient, issues, emailId);
    const handoff: EmailHandoff = recipient === 'sender' ? { recipient, email: sender, draft } : { recipient, draft };
    return {
      status,
      shipment,
      issues,
      handoff,
    };
  }
}
