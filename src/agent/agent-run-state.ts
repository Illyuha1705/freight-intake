import type { QuoteProcessingResult } from '../shipments/quote-processing.service.js';
import type { ShipmentValidation } from '../shipments/shipment-validator.js';

type FinalAction = 'create_pricing_request' | 'draft_customer_reply' | 'escalate_to_coordinator';

interface AgentStep {
  step: number;
  tool: string;
  outcome: ShipmentValidation['status'] | 'success' | 'rejected';
}

export class AgentRunState {
  readonly history: AgentStep[] = [];
  private validation?: ShipmentValidation;
  private completed?: { action: FinalAction; result: QuoteProcessingResult };
  private finalizing = false;

  get finalAction(): FinalAction | undefined {
    return this.completed?.action;
  }

  clearValidation(): void {
    this.assertOpen();
    this.validation = undefined;
  }

  validate(check: () => ShipmentValidation) {
    this.clearValidation();
    this.validation = check();
    const { status, issues } = this.validation;
    return { status, issues };
  }

  async finalize(
    action: FinalAction,
    execute: (validation: ShipmentValidation) => QuoteProcessingResult | Promise<QuoteProcessingResult>,
  ): Promise<QuoteProcessingResult> {
    this.assertOpen();
    if (!this.validation) {
      throw new Error('Call validate_shipment before choosing a final action');
    }

    this.finalizing = true;
    try {
      const result = await execute(this.validation);
      this.completed = { action, result };
      return result;
    } finally {
      this.finalizing = false;
    }
  }

  getResult(): QuoteProcessingResult {
    if (!this.completed) {
      throw new Error('Freight intake requires exactly one successful final action');
    }
    return this.completed.result;
  }

  private assertOpen(): void {
    if (this.finalizing || this.completed) {
      throw new Error('A final action is already in progress or complete');
    }
  }
}
