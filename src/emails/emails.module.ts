import { Module } from '@nestjs/common';
import { EmailParser } from './email-parser.js';
import { EmailService } from './email.service.js';

@Module({
  providers: [EmailParser, EmailService],
  exports: [EmailParser, EmailService],
})
export class EmailsModule {}
