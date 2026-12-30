import { expect, test, vi } from 'vitest';
import { IssueHumanizer } from '../dist/shipments/issues/issue-humanizer.js';
import { QuoteProcessingService } from '../dist/shipments/quote-processing.service.js';
import { ShipmentValidator } from '../dist/shipments/shipment-validator.js';

const shipment = {
  transportMode: 'air',
  origin: 'MUC',
  destination: 'GVA',
  totalWeight: null,
  dimensions: { length: 97, width: 63, height: 45, unit: 'cm', source: '97 x 63 x 45 cm' },
};

function setup() {
  const humanizer = new IssueHumanizer({
    generate: vi.fn().mockRejectedValue(new Error('Unexpected LLM call')),
  });
  const humanize = vi.spyOn(humanizer, 'humanize');
  const service = new QuoteProcessingService(new ShipmentValidator(), humanizer);
  return { service, humanize };
}

test('can revalidate corrected details before creating a pricing request without drafting', () => {
  const { service, humanize } = setup();
  const incomplete = service.validateShipment(shipment);
  expect(incomplete.status).toBe('missing_details');
  expect(() => service.createPricingRequest(incomplete)).toThrow('Pricing requires');

  const corrected = service.validateShipment({
    ...incomplete.shipment,
    origin: ' MUC ',
    totalWeight: { value: '150', unit: 'kgs', source: '150 kgs' },
  });
  expect(corrected).not.toHaveProperty('pricingRequest');
  expect(service.createPricingRequest(corrected)).toEqual({
    status: 'ready_for_pricing',
    summary: 'The shipment details are complete and the request is ready for pricing.',
    shipment: corrected.shipment,
    pricingRequest: {
      transportMode: 'air',
      origin: 'MUC',
      destination: 'GVA',
      totalWeight: { value: 150, unit: 'kg' },
      dimensions: { length: 97, width: 63, height: 45, unit: 'cm' },
    },
  });
  expect(humanize).not.toHaveBeenCalled();
});

test('drafts a clarification only when explicitly requested for a supported shipment', async () => {
  const { service, humanize } = setup();
  const validation = service.validateShipment(shipment);
  await expect(service.escalateToCoordinator(validation)).rejects.toThrow('Coordinator review requires');
  expect(humanize).not.toHaveBeenCalled();

  const draft = 'Please confirm the total shipment weight and unit.';
  humanize.mockResolvedValue(draft);
  const result = await service.draftCustomerReply(validation, 'sender@example.test', '42');
  expect(result).toMatchObject({
    status: 'missing_details',
    handoff: { recipient: 'sender', email: 'sender@example.test', draft },
  });
  expect(humanize.mock.calls).toEqual([['sender', validation.issues, '42']]);
});

test('prepares a coordinator draft for an unsupported shipment with missing details', async () => {
  const { service, humanize } = setup();
  const draft = 'Please review this rail request and confirm the total weight.';
  humanize.mockResolvedValue(draft);
  const raw = { ...shipment, transportMode: 'rail' };
  const validation = service.validateShipment(raw);
  await expect(service.draftCustomerReply(validation, 'sender@example.test')).rejects.toThrow('A customer reply requires');
  expect(humanize).not.toHaveBeenCalled();

  const result = await service.escalateToCoordinator(validation, '41');

  const issues = [
    { type: 'unsupported', message: 'Requested transport mode: rail. The demo supports air freight.' },
    { type: 'missing_details', message: 'Total shipment weight with its unit' },
  ];
  expect(result).toMatchObject({
    status: 'unsupported',
    issues,
    handoff: { recipient: 'coordinator', draft },
  });
  expect(humanize.mock.calls).toEqual([['coordinator', issues, '41']]);
});
