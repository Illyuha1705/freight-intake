import { Injectable } from '@nestjs/common';
import { simpleParser } from 'mailparser';
import { EmailClassifier } from './classification/email-classifier.js';
import type { ShipmentDetails } from './extraction/shipment-details.schema.js';
import { ShipmentExtractor } from './extraction/shipment-extractor.js';
import { IssueHumanizer } from './issues/issue-humanizer.js';
import { ShipmentValidator, type ShipmentIssue } from './issues/shipment-validator.js';

type Handoff =
  | { recipient: 'sender'; email: string; draft: string }
  | { recipient: 'coordinator'; draft: string };

type IntakeResult =
  | { skipped: 'message_too_large' | 'missing_sender_or_content' | 'content_too_long' }
  | { intent: 'ignore_unrelated' }
  | { intent: 'quote_request'; status: 'ready_for_pricing'; shipment: ShipmentDetails }
  | {
    intent: 'quote_request';
    status: 'missing_details' | 'unsupported';
    shipment: ShipmentDetails;
    issues: ShipmentIssue[];
    handoff: Handoff;
  };

@Injectable()
export class QuoteIntakeService {
  constructor(
    private readonly classifier: EmailClassifier,
    private readonly extractor: ShipmentExtractor,
    private readonly validator: ShipmentValidator,
    private readonly humanizer: IssueHumanizer,
  ) {}

  async process(source: Buffer | null): Promise<IntakeResult> {
    if (!source) {
      return { skipped: 'message_too_large' };
    }

    const email = await simpleParser(source, { skipImageLinks: true });
    const subject = email.subject?.trim() ?? '';
    const body = email.text?.trim() ?? '';
    const sender = email.from?.value[0]?.address;
    if (!sender || (!subject && !body)) {
      return { skipped: 'missing_sender_or_content' };
    }
    if (subject.length + body.length > 32_000) {
      return { skipped: 'content_too_long' };
    }

    const intent = await this.classifier.classify(subject, body);
    if (intent === 'ignore_unrelated') {
      return { intent };
    }

    const shipment = await this.extractor.extract(subject, body);
    const issues = this.validator.validate(shipment);
    if (issues.length === 0) {
      return { intent, status: 'ready_for_pricing', shipment };
    }

    const unsupported = issues.some(({ type }) => type === 'unsupported');
    const recipient = unsupported ? 'coordinator' : 'sender';
    const draft = await this.humanizer.humanize(recipient, issues);
    return {
      intent,
      status: unsupported ? 'unsupported' : 'missing_details',
      shipment,
      issues,
      handoff: recipient === 'sender' ? { recipient, email: sender, draft } : { recipient, draft },
    };
  }
}
