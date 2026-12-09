import { Injectable } from '@nestjs/common';
import { LlmClient } from '../../llm/llm-client.js';
import { shipmentDetailsSchema } from '../../llm/schemas/shipment-details.schema.js';

@Injectable()
export class ShipmentExtractor {
  constructor(private readonly llmClient: LlmClient) {}

  extract(subject: string, body: string, emailId?: string): Promise<unknown> {
    return this.llmClient.generate({
      schemaName: 'shipment_details',
      schema: shipmentDetailsSchema,
      promptFile: new URL('../../llm/templates/shipment-extractor.md', import.meta.url),
      input: JSON.stringify({ subject, body }),
      emailId,
    });
  }
}
