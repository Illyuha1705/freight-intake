import { jsonSchema, tool, type ToolSet } from 'ai';
import { shipmentDetailsSchema, type ShipmentDetails } from '../llm/schemas/shipment-details.schema.js';
import type { QuoteProcessingResult, QuoteProcessingService } from '../shipments/quote-processing.service.js';
import type { ShipmentValidation } from '../shipments/shipment-validator.js';

interface IntakeContext {
  sender: string;
  emailId?: string;
}

const finalAction = {
  strict: true,
  inputSchema: jsonSchema<Record<string, never>>({
    type: 'object',
    properties: {},
    required: [],
    additionalProperties: false,
  }),
  // Keep the full result for the caller, including any draft and recipient.
  toModelOutput: ({ output }: { output: QuoteProcessingResult }) => ({
    type: 'text' as const,
    value: output.summary,
  }),
};

export function createFreightIntakeTools(quotes: QuoteProcessingService, { sender, emailId }: IntakeContext) {
  let lastValidation: ShipmentValidation | undefined;

  function requireValidation(): ShipmentValidation {
    if (!lastValidation) {
      throw new Error('Call validate_shipment before choosing a final action');
    }
    return lastValidation;
  }

  return {
    validate_shipment: tool({
      description: 'Validate the shipment from the email. Use null for unknown facts. Revalidate after corrections.',
      strict: true,
      inputSchema: jsonSchema<ShipmentDetails>(shipmentDetailsSchema),
      execute: (shipment) => {
        // A failed correction must not leave the previous shipment usable.
        lastValidation = undefined;
        lastValidation = quotes.validateShipment(shipment, emailId);
        return { status: lastValidation.status, issues: lastValidation.issues };
      },
    }),
    create_pricing_request: tool({
      ...finalAction,
      description: 'Prepare a pricing request when the latest validation returned ready_for_pricing.',
      execute: () => quotes.createPricingRequest(requireValidation()),
    }),
    draft_customer_reply: tool({
      ...finalAction,
      description: 'Draft a clarification for the sender when validation returned missing_details. Does not send email.',
      execute: () => quotes.draftCustomerReply(requireValidation(), sender, emailId),
    }),
    escalate_to_coordinator: tool({
      ...finalAction,
      description: 'Draft a coordinator handoff when validation returned unsupported, even if details are missing.',
      execute: () => quotes.escalateToCoordinator(requireValidation(), emailId),
    }),
  } satisfies ToolSet;
}
