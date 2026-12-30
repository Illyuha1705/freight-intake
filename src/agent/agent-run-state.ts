import type { QuoteProcessingResult } from '../shipments/quote-processing.service.js';
import type { ShipmentValidation } from '../shipments/shipment-validator.js';

type FinalAction = 'create_pricing_request' | 'draft_customer_reply' | 'escalate_to_coordinator';

export class AgentRunState {
  private validation?: ShipmentValidation;
  private completed?: { action: FinalAction; result: QuoteProcessingResult };

  get finalAction(): FinalAction | undefined {
    return this.completed?.action;
  }

  validate(check: () => ShipmentValidation) {
    // A failed correction must not leave the previous shipment usable.
    this.validation = undefined;
    this.validation = check();
    const { status, issues } = this.validation;
    return { status, issues };
  }

  async finalize(
    action: FinalAction,
    execute: (validation: ShipmentValidation) => QuoteProcessingResult | Promise<QuoteProcessingResult>,
  ): Promise<QuoteProcessingResult> {
    if (!this.validation) {
      throw new Error('Call validate_shipment before choosing a final action');
    }
    if (this.completed) {
      throw new Error('A final action already succeeded');
    }
    const result = await execute(this.validation);
    this.completed = { action, result };
    return result;
  }

  getResult(): QuoteProcessingResult {
    if (!this.completed) {
      throw new Error('Freight intake requires exactly one successful final action');
    }
    return this.completed.result;
  }
}
