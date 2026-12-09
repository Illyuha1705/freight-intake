import { expect, test, vi } from 'vitest';
import { IssueHumanizer } from '../dist/shipments/issues/issue-humanizer.js';
import { QuoteProcessingService } from '../dist/shipments/quote-processing.service.js';
import { ShipmentValidator } from '../dist/shipments/shipment-validator.js';

test('routes an unsupported shipment with missing details to the coordinator', async () => {
  const draft = 'Please review this rail request and confirm the total weight.';
  const humanizer = new IssueHumanizer({
    generate: vi.fn().mockRejectedValue(new Error('Unexpected LLM call')),
  });
  const humanize = vi.spyOn(humanizer, 'humanize').mockResolvedValue(draft);
  const service = new QuoteProcessingService(new ShipmentValidator(), humanizer);
  const raw = {
    transportMode: 'rail',
    origin: 'MUC',
    destination: 'GVA',
    totalWeight: null,
    dimensions: { length: 97, width: 63, height: 45, unit: 'cm', source: '97 x 63 x 45 cm' },
  };

  const result = await service.process(raw, 'sender@example.test', '41');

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
