import { asSchema } from 'ai';
import { assert, expect, test, vi } from 'vitest';
import { AgentRunState } from '../dist/agent/agent-run-state.js';
import { createFreightIntakeTools } from '../dist/agent/freight-intake.tools.js';
import { shipmentDetailsSchema, type ShipmentDetails } from '../dist/llm/schemas/shipment-details.schema.js';
import { IssueHumanizer } from '../dist/shipments/issues/issue-humanizer.js';
import { QuoteProcessingService } from '../dist/shipments/quote-processing.service.js';
import { ShipmentValidator } from '../dist/shipments/shipment-validator.js';

const call = { toolCallId: 'call-1', messages: [], context: {} };
const email = { sender: 'shipper@example.test', emailId: '42' };
const shipment: ShipmentDetails = {
  transportMode: 'air',
  origin: 'LIS',
  destination: 'OSL',
  totalWeight: null,
  dimensions: { length: 80, width: 55, height: 39, unit: 'cm', source: '80 x 55 x 39 cm' },
};

function setup() {
  const generate = vi.fn().mockResolvedValue({ message: 'Draft for review' });
  const quotes = new QuoteProcessingService(new ShipmentValidator(), new IssueHumanizer({ generate }));
  const state = new AgentRunState();
  return { quotes, generate, state, tools: createFreightIntakeTools(quotes, email, state) };
}

test('only validation accepts shipment data from the model', async () => {
  const { tools } = setup();
  expect(await asSchema(tools.validate_shipment.inputSchema).jsonSchema).toEqual(shipmentDetailsSchema);
  for (const action of [tools.create_pricing_request, tools.draft_customer_reply, tools.escalate_to_coordinator]) {
    expect(await asSchema(action.inputSchema).jsonSchema).toEqual({
      type: 'object', properties: {}, required: [], additionalProperties: false,
    });
    await expect(action.execute({}, call)).rejects.toThrow('validate_shipment');
  }
});

test('pricing uses the latest validated details and rejects incomplete shipments', async () => {
  const { tools, generate, state } = setup();
  const validation = await tools.validate_shipment.execute(shipment, call);
  expect(validation).toMatchObject({ status: 'missing_details', issues: [{ type: 'missing_details' }] });
  await expect(tools.create_pricing_request.execute({}, call)).rejects.toThrow('Pricing requires');
  expect(state.finalAction).toBeUndefined();
  expect(() => state.getResult()).toThrow('exactly one successful final action');

  await tools.validate_shipment.execute({
    ...shipment,
    totalWeight: { value: 210, unit: 'kg', source: 'Gross weight 210 kg' },
  }, call);
  const result = await tools.create_pricing_request.execute({}, call);
  expect(state.finalAction).toBe('create_pricing_request');
  expect(state.getResult()).toBe(result);
  expect(result).toMatchObject({
    status: 'ready_for_pricing',
    pricingRequest: { totalWeight: { value: 210, unit: 'kg' } },
  });
  expect(generate).not.toHaveBeenCalled();
});

test('a failed correction clears the previous validation', async () => {
  const { quotes, tools } = setup();
  await tools.validate_shipment.execute(shipment, call);
  vi.spyOn(quotes, 'validateShipment').mockImplementationOnce(() => { throw new Error('Invalid correction'); });
  expect(() => tools.validate_shipment.execute(shipment, call)).toThrow('Invalid correction');
  await expect(tools.draft_customer_reply.execute({}, call)).rejects.toThrow('validate_shipment');
});

test('blocks competing calls while drafting and preserves the first successful result', async () => {
  const { tools, state, generate } = setup();
  await tools.validate_shipment.execute(shipment, call);

  const first = tools.draft_customer_reply.execute({}, call);
  const duplicate = tools.draft_customer_reply.execute({}, call);
  expect(() => tools.validate_shipment.execute(shipment, call)).toThrow('already in progress');
  await expect(duplicate).rejects.toThrow('already in progress');
  const result = await first;

  await expect(tools.draft_customer_reply.execute({}, call)).rejects.toThrow('final action');
  expect(() => tools.validate_shipment.execute(shipment, call)).toThrow('final action');
  expect(generate).toHaveBeenCalledOnce();
  expect(state.finalAction).toBe('draft_customer_reply');
  expect(state.getResult()).toBe(result);
});

test('interleaved runs keep their own validation, sender and email ID', async () => {
  const { quotes, tools, generate } = setup();
  const other = createFreightIntakeTools(quotes, { sender: 'other@example.test', emailId: '43' });
  await tools.validate_shipment.execute(shipment, call);
  await expect(other.draft_customer_reply.execute({}, call)).rejects.toThrow('validate_shipment');
  await other.validate_shipment.execute({ ...shipment, transportMode: 'rail' }, call);
  await expect(other.draft_customer_reply.execute({}, call)).rejects.toThrow('A customer reply requires');

  const reply = await tools.draft_customer_reply.execute({}, call);
  assert('handoff' in reply);
  expect(reply.handoff).toEqual({ recipient: 'sender', email: email.sender, draft: 'Draft for review' });
  expect(await tools.draft_customer_reply.toModelOutput?.({ toolCallId: call.toolCallId, input: {}, output: reply }))
    .toEqual({ type: 'text', value: reply.summary });

  expect(await other.escalate_to_coordinator.execute({}, call)).toMatchObject({
    status: 'unsupported',
    handoff: { recipient: 'coordinator', draft: 'Draft for review' },
  });
  expect(generate.mock.calls.map(([request]) => request.emailId)).toEqual(['42', '43']);
});
