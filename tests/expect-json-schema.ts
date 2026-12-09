import { Ajv } from 'ajv';
import { expect } from 'vitest';

const ajv = new Ajv();

export function expectJsonSchema(schema: Record<string, unknown>, value: unknown, label: string): void {
  const validate = ajv.compile(schema);
  const valid = validate(value);
  expect(valid, `${label}: ${ajv.errorsText(validate.errors)}`).toBe(true);
}
