import { Injectable, Logger } from '@nestjs/common';
import type { EmailHandoff } from '../emails/email.service.js';
import type { ShipmentDetails } from '../llm/schemas/shipment-details.schema.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import { ShipmentValidator, type PricingRequest, type ShipmentIssue } from './shipment-validator.js';

const missingDetailsList = new Intl.ListFormat('en', { type: 'conjunction' });

export type QuoteProcessingResult = { summary: string } & (
  | { status: 'ready_for_pricing'; shipment: ShipmentDetails; pricingRequest: PricingRequest }
  | {
    status: 'missing_details' | 'unsupported';
    shipment: ShipmentDetails;
    issues: ShipmentIssue[];
    handoff: EmailHandoff;
  }
);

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
      this.logger.log({
        event: 'shipment_validated',
        emailId,
        status: 'ready_for_pricing',
        issueCount: 0,
        issues: [],
      });
      return {
        status: 'ready_for_pricing',
        summary: 'The shipment details are complete and the request is ready for pricing.',
        shipment,
        pricingRequest: validation.pricingRequest,
      };
    }

    const { issues } = validation;

    const unsupportedIssue = issues.find(({ type }) => type === 'unsupported');
    const status = unsupportedIssue ? 'unsupported' : 'missing_details';
    const recipient = unsupportedIssue ? 'coordinator' : 'sender';
    this.logger.log({ event: 'shipment_validated', emailId, status, issueCount: issues.length, issues });
    const draft = await this.humanizer.humanize(recipient, issues, emailId);
    const handoff: EmailHandoff = recipient === 'sender' ? { recipient, email: sender, draft } : { recipient, draft };

    const summary = unsupportedIssue ? [unsupportedIssue.message] : [];
    const missingDetails = issues
      .filter(({ type }) => type === 'missing_details')
      .map(({ message }) => `the ${message.charAt(0).toLowerCase()}${message.slice(1)}`);
    if (missingDetails.length) {
      summary.push(`The request still needs ${missingDetailsList.format(missingDetails)}.`);
    }
    summary.push(recipient === 'sender'
      ? 'A clarification draft is ready for the sender.'
      : 'A draft is ready for coordinator review.');

    return {
      status,
      summary: summary.join(' '),
      shipment,
      issues,
      handoff,
    };
  }
}
