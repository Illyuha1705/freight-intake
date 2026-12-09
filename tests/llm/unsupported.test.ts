import { test } from 'vitest';
import { verifyLlmFixture } from './verify-fixture.js';

test('unsupported', () => verifyLlmFixture('unsupported'));
