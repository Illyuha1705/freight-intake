import { Injectable, Logger } from '@nestjs/common';
import type { EmailHandoff } from '../emails/email.service.js';
import type { ShipmentDetails } from '../llm/schemas/shipment-details.schema.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import {
  ShipmentValidator,
  type PricingRequest,
  type ShipmentIssue,
  type ShipmentValidation,
} from './shipment-validator.js';

const missingDetailsList = new Intl.ListFormat('en', { type: 'conjunction' });

type PricingResult = {
  status: 'ready_for_pricing';
  shipment: ShipmentDetails;
  pricingRequest: PricingRequest;
  summary: string;
};

type HandoffResult = {
  status: 'missing_details' | 'unsupported';
  shipment: ShipmentDetails;
  issues: ShipmentIssue[];
  handoff: EmailHandoff;
  summary: string;
};

export type QuoteProcessingResult = PricingResult | HandoffResult;

@Injectable()
export class QuoteProcessingService {
  private readonly logger = new Logger(QuoteProcessingService.name);

  constructor(
    private readonly validator: ShipmentValidator,
    private readonly humanizer: IssueHumanizer,
  ) {}

  async process(rawExtraction: unknown, sender: string, emailId?: string): Promise<QuoteProcessingResult> {
    const validation = this.validateShipment(rawExtraction, emailId);
    switch (validation.status) {
      case 'ready_for_pricing':
        return this.createPricingRequest(validation);
      case 'missing_details':
        return this.draftCustomerReply(validation, sender, emailId);
      case 'unsupported':
        return this.escalateToCoordinator(validation, emailId);
    }
  }

  validateShipment(rawExtraction: unknown, emailId?: string): ShipmentValidation {
    const shipment = this.validator.normalizeExtraction(rawExtraction);
    const validation = this.validator.validate(shipment);
    this.logger.log({
      event: 'shipment_validated',
      emailId,
      status: validation.status,
      issueCount: validation.issues.length,
      issues: validation.issues,
    });
    return validation;
  }

  createPricingRequest(validation: ShipmentValidation): PricingResult {
    if (validation.status !== 'ready_for_pricing') {
      throw new Error('Pricing requires a complete, supported shipment');
    }

    const { shipment } = validation;
    const { totalWeight, dimensions } = shipment;
    return {
      status: validation.status,
      summary: 'The shipment details are complete and the request is ready for pricing.',
      shipment,
      pricingRequest: {
        transportMode: shipment.transportMode,
        origin: shipment.origin.trim(),
        destination: shipment.destination.trim(),
        totalWeight: { value: totalWeight.value, unit: totalWeight.unit },
        dimensions: {
          length: dimensions.length,
          width: dimensions.width,
          height: dimensions.height,
          unit: dimensions.unit,
        },
      },
    };
  }

  async draftCustomerReply(validation: ShipmentValidation, sender: string, emailId?: string): Promise<HandoffResult> {
    if (validation.status !== 'missing_details') {
      throw new Error('A customer reply requires missing details on a supported shipment');
    }
    const draft = await this.humanizer.humanize('sender', validation.issues, emailId);
    return {
      ...validation,
      summary: this.issueSummary(validation.issues),
      handoff: { recipient: 'sender', email: sender, draft },
    };
  }

  async escalateToCoordinator(validation: ShipmentValidation, emailId?: string): Promise<HandoffResult> {
    if (validation.status !== 'unsupported') {
      throw new Error('Coordinator review requires an unsupported shipment');
    }
    const draft = await this.humanizer.humanize('coordinator', validation.issues, emailId);
    return {
      ...validation,
      summary: this.issueSummary(validation.issues),
      handoff: { recipient: 'coordinator', draft },
    };
  }

  private issueSummary(issues: ShipmentIssue[]): string {
    const unsupportedIssue = issues.find(({ type }) => type === 'unsupported');
    const summary = unsupportedIssue ? [unsupportedIssue.message] : [];
    const missingDetails = issues
      .filter(({ type }) => type === 'missing_details')
      .map(({ message }) => `the ${message.charAt(0).toLowerCase()}${message.slice(1)}`);
    if (missingDetails.length) {
      summary.push(`The request still needs ${missingDetailsList.format(missingDetails)}.`);
    }
    summary.push(unsupportedIssue
      ? 'A draft is ready for coordinator review.'
      : 'A clarification draft is ready for the sender.');

    return summary.join(' ');
  }
}
