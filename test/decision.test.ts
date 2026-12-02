// Decision-engine tests — the rule set is deterministic, so every branch is
// provable without touching the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from '../src/decision.js';
import type { DecisionInput } from '../src/decision.js';
import type { PriceSnapshot } from '../src/price.js';

function prices(over: Partial<PriceSnapshot> = {}): PriceSnapshot {
  return {
    timestamp: '2026-12-02T00:00:00.000Z',
    hbarUsd: 0.05,
    hbarChange24hPct: 1.0,
    sauceUsd: 0.0077,
    sauceChange24hPct: 0,
    onChainSaucePerHbar: 0.154,
    feedDivergencePct: 0.5,
    source: 'coingecko+onchain',
    ...over,
  };
}

function input(over: Partial<DecisionInput> = {}): DecisionInput {
  return {
    prices: prices(),
    sauceBalance: 0,
    hbarBalance: 100,
    spentTodayHbar: 0,
    secondsSinceLastTrade: Infinity,
    ...over,
  };
}

test('dip buy: SAUCE -3%, HBAR flat => BUY 10 HBAR', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: -3 }) }));
  assert.equal(d.action, 'BUY_SAUCE');
  assert.equal(d.amount, 10);
});

test('crash guard: SAUCE -3% but HBAR -6% => HOLD', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: -3, hbarChange24hPct: -6 }) }));
  assert.equal(d.action, 'HOLD');
  assert.match(d.summary, /crash guard/i);
});

test('take-profit: SAUCE +9% with balance => SELL 25%', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: 9 }), sauceBalance: 2000 }));
  assert.equal(d.action, 'SELL_SAUCE');
  assert.equal(d.amount, 500);
});

test('take-profit blocked when SAUCE balance below minimum', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: 9 }), sauceBalance: 100 }));
  assert.equal(d.action, 'HOLD');
});

test('no signal inside the band => HOLD', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: 1.5 }) }));
  assert.equal(d.action, 'HOLD');
});

test('feed divergence is informational on testnet, not a block', () => {
  // Testnet pool prices do not track the real market (57 SAUCE/HBAR on-chain
  // vs ~0.15 implied by CoinGecko) — divergence must not block a dip buy.
  const d = decide(input({ prices: prices({ sauceChange24hPct: -3, feedDivergencePct: 37749 }) }));
  assert.equal(d.action, 'BUY_SAUCE');
  assert.match(d.reasons.join(' '), /testnet/);
});

test('cooldown blocks a dip buy', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: -4 }), secondsSinceLastTrade: 60 }));
  assert.equal(d.action, 'HOLD');
});

test('daily budget exhausted => HOLD', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: -4 }), spentTodayHbar: 50 }));
  assert.equal(d.action, 'HOLD');
  assert.match(d.summary, /budget/i);
});

test('buy size clamps to remaining daily budget', () => {
  const d = decide(input({ prices: prices({ sauceChange24hPct: -4 }), spentTodayHbar: 45 }));
  assert.equal(d.action, 'BUY_SAUCE');
  assert.equal(d.amount, 5);
});
