import { Injectable } from '@nestjs/common';
import { simpleParser, type ParsedMail } from 'mailparser';

@Injectable()
export class EmailParser {
  parse(source: Buffer): Promise<ParsedMail> {
    return simpleParser(source, { skipImageLinks: true });
  }
}
