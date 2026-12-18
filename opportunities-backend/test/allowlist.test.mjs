/**
 * Unit tests for lib/allowlist.mjs. Stubs the SSMClient via mock import
 * loader? Simpler: directly stub by overwriting the module-level SSM
 * client. Since the module creates its own SSMClient instance we can't
 * stub it from outside. Instead, we test the pure behavior by varying
 * `ALLOWLIST_SSM_PATH` env around each case to force cache misses, and
 * rely on `_resetCacheForTests()` to reset state between assertions.
 *
 * Full end-to-end verification against SSM runs in the deploy smoke test
 * (see scripts/deploy-opportunities-test.sh).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowed, _resetCacheForTests } from '../lib/allowlist.mjs';

// With no SSM path, the fetch returns an empty set — every email is denied.
test('isAllowed: missing SSM path denies all', async () => {
  const prev = process.env.ALLOWLIST_SSM_PATH;
  delete process.env.ALLOWLIST_SSM_PATH;
  _resetCacheForTests();
  try {
    assert.equal(await isAllowed('president@betterstartusa.org'), false);
    assert.equal(await isAllowed(''), false);
    assert.equal(await isAllowed(undefined), false);
  } finally {
    if (prev !== undefined) process.env.ALLOWLIST_SSM_PATH = prev;
  }
});
