import { Injectable } from '@nestjs/common';
import { simpleParser } from 'mailparser';
import { EmailClassifier } from './classification/email-classifier.js';
import type { EmailIntent } from './classification/email-intent.schema.js';

type IntakeResult =
  | { intent: EmailIntent }
  | { skipped: 'message_too_large' | 'missing_sender_or_content' | 'content_too_long' };

@Injectable()
export class QuoteIntakeService {
  constructor(private readonly classifier: EmailClassifier) {}

  async process(source: Buffer | null): Promise<IntakeResult> {
    if (!source) {
      return { skipped: 'message_too_large' };
    }

    const email = await simpleParser(source, { skipImageLinks: true });
    const subject = email.subject?.trim() ?? '';
    const body = email.text?.trim() ?? '';
    if (!email.from?.value[0]?.address || (!subject && !body)) {
      return { skipped: 'missing_sender_or_content' };
    }
    if (subject.length + body.length > 32_000) {
      return { skipped: 'content_too_long' };
    }

    const intent = await this.classifier.classify(subject, body);
    return { intent };
  }
}
