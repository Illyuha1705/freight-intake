import { Injectable, Logger } from '@nestjs/common';
import { simpleParser } from 'mailparser';
import { QuoteProcessingService, type QuoteProcessingResult } from '../shipments/quote-processing.service.js';
import { EmailClassifier } from './classification/email-classifier.js';
import { ShipmentExtractor } from './extraction/shipment-extractor.js';
import { MockEmailSender } from './issues/mock-email-sender.js';

type IntakeResult =
  | { skipped: 'message_too_large' | 'missing_sender_or_content' | 'content_too_long' }
  | { intent: 'ignore_unrelated' }
  | ({ intent: 'quote_request' } & QuoteProcessingResult);

@Injectable()
export class QuoteIntakeService {
  private readonly logger = new Logger(QuoteIntakeService.name);

  constructor(
    private readonly classifier: EmailClassifier,
    private readonly extractor: ShipmentExtractor,
    private readonly quotes: QuoteProcessingService,
    private readonly emailSender: MockEmailSender,
  ) {}

  async process(source: Buffer | null, emailId?: string): Promise<IntakeResult> {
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

    const rawExtraction = await this.extractor.extract(subject, body);
    this.logger.log({ event: 'shipment_extracted', emailId, rawExtraction });

    const result = await this.quotes.process(rawExtraction, sender);
    if ('handoff' in result) {
      this.emailSender.sendEmail(result.handoff);
    }
    return { intent, ...result };
  }
}
