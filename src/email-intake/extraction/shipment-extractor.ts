import { Injectable } from '@nestjs/common';
import { LlmClient } from '../llm/llm-client.js';
import { parseShipmentDetails, shipmentDetailsSchema, type ShipmentDetails } from './shipment-details.schema.js';

@Injectable()
export class ShipmentExtractor {
  constructor(private readonly llmClient: LlmClient) {}

  extract(subject: string, body: string): Promise<ShipmentDetails> {
    return this.llmClient.generate({
      schemaName: 'shipment_details',
      schema: shipmentDetailsSchema,
      promptFile: new URL('./shipment-extractor.md', import.meta.url),
      input: JSON.stringify({ subject, body }),
      parseOutput: parseShipmentDetails,
    });
  }
}
