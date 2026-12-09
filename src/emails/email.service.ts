import { Injectable, Logger } from '@nestjs/common';

export type EmailHandoff =
  | { recipient: 'sender'; email: string; draft: string }
  | { recipient: 'coordinator'; draft: string };

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  sendEmail(message: EmailHandoff): void {
    this.logger.log({ event: 'mock_email_send', recipient: message.recipient });
  }
}
