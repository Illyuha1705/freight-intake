import { Injectable, Logger } from '@nestjs/common';

import type { EmailHandoff } from '../../shipments/quote-processing.service.js';

@Injectable()
export class MockEmailSender {
  private readonly logger = new Logger(MockEmailSender.name);

  sendEmail(message: EmailHandoff): void {
    this.logger.log({ event: 'mock_email_send', recipient: message.recipient });
  }
}
