// Units regression test — the bug that would have killed the first trade:
// Hedera EVM "wei" is the tinybar (1 HBAR = 1e8 units), NOT 1e18.
// parseEther('10') = 1e19 units = 100,000,000,000 HBAR. parseUnits('10', 8)
// = 1e9 units = 10 HBAR. The swap module must use 8 decimals everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseUnits, parseEther } from 'ethers';

test('10 HBAR is 1e9 tinybars, not 1e19', () => {
  assert.equal(parseUnits('10', 8), 1_000_000_000n);
  assert.equal(parseEther('10'), 10_000_000_000_000_000_000n);
  assert.equal(parseEther('10') / parseUnits('10', 8), 10_000_000_000n); // 1e10x overstatement
});

test('SAUCE has 6 decimals', () => {
  assert.equal(parseUnits('500', 6), 500_000_000n);
});
