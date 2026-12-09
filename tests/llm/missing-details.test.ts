import { test } from 'vitest';
import { verifyLlmFixture } from './verify-fixture.js';

test('missing-details', () => verifyLlmFixture('missing-details'));
