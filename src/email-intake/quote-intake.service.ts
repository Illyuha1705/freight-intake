import { Injectable, Logger } from '@nestjs/common';
import { EmailParser } from '../emails/email-parser.js';
import { EmailService } from '../emails/email.service.js';
import { QuoteProcessingService, type QuoteProcessingResult } from '../shipments/quote-processing.service.js';
import { EmailClassifier } from './classification/email-classifier.js';
import { ShipmentExtractor } from './extraction/shipment-extractor.js';

type IntakeResult =
  | {
    skipped: 'message_too_large' | 'missing_sender_or_content' | 'content_too_long';
    summary: string;
  }
  | { intent: 'ignore_unrelated'; summary: string }
  | ({ intent: 'quote_request' } & QuoteProcessingResult);

@Injectable()
export class QuoteIntakeService {
  private readonly logger = new Logger(QuoteIntakeService.name);

  constructor(
    private readonly emailParser: EmailParser,
    private readonly classifier: EmailClassifier,
    private readonly extractor: ShipmentExtractor,
    private readonly quotes: QuoteProcessingService,
    private readonly emailService: EmailService,
  ) {}

  async process(source: Buffer | null, emailId?: string): Promise<IntakeResult> {
    if (!source) {
      return {
        skipped: 'message_too_large',
        summary: 'The email exceeds the message size limit and was skipped.',
      };
    }

    const email = await this.emailParser.parse(source);
    const subject = email.subject?.trim() ?? '';
    const body = email.text?.trim() ?? '';
    const sender = email.from?.value[0]?.address;
    if (!sender || (!subject && !body)) {
      return {
        skipped: 'missing_sender_or_content',
        summary: 'The sender address or message text is missing, so the email was skipped.',
      };
    }
    if (subject.length + body.length > 32_000) {
      return {
        skipped: 'content_too_long',
        summary: 'The email text exceeds the processing limit and was skipped.',
      };
    }

    const intent = await this.classifier.classify(subject, body, emailId);
    this.logger.log({ event: 'email_classified', emailId, intent });
    if (intent === 'ignore_unrelated') {
      return {
        intent,
        summary: 'The email is unrelated to a new freight request.',
      };
    }

    const rawExtraction = await this.extractor.extract(subject, body, emailId);
    const result = await this.quotes.process(rawExtraction, sender, emailId);
    if ('handoff' in result) {
      this.emailService.sendEmail(result.handoff, emailId);
    }
    return { intent, ...result };
  }
}
