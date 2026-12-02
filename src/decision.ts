// Sentinel decision engine — a transparent, auditable rule set.
//
// The agent does NOT pretend an LLM picks its trades. Every decision is a
// deterministic function of live prices + guardrail state, and every rule
// that fires is named in the decision record (see `reasons`). An optional
// LLM may add a one-paragraph commentary on the decision, but it can never
// change the decision. That is the honest design: the "intelligence" is the
// agent sensing live data, applying a stated policy, acting, and explaining.
import { CONFIG } from './config.js';
import type { PriceSnapshot } from './price.js';

export type Action = 'BUY_SAUCE' | 'SELL_SAUCE' | 'HOLD';

export interface DecisionInput {
  prices: PriceSnapshot;
  /** Agent's current SAUCE balance (whole tokens). */
  sauceBalance: number;
  /** Agent's current HBAR balance. */
  hbarBalance: number;
  /** HBAR already spent on trades today (for the daily budget). */
  spentTodayHbar: number;
  /** Seconds since the last executed trade (Infinity if never). */
  secondsSinceLastTrade: number;
}

export interface Decision {
  action: Action;
  /** Size in HBAR for BUY, in SAUCE for SELL, 0 for HOLD. */
  amount: number;
  /** Every rule that fired, in plain language — the audit trail. */
  reasons: string[];
  /** Human-readable one-line summary. */
  summary: string;
  decidedAt: string;
}

const fmt = (n: number, d = 2) => n.toFixed(d);

export function decide(input: DecisionInput): Decision {
  const { prices: p, sauceBalance, hbarBalance, spentTodayHbar, secondsSinceLastTrade } = input;
  const reasons: string[] = [];
  const decidedAt = new Date().toISOString();

  // --- Feed health gates (apply to any trade) ---
  const feedsOk =
    Number.isFinite(p.sauceUsd) &&
    Number.isFinite(p.hbarUsd) &&
    Number.isFinite(p.sauceChange24hPct) &&
    Number.isFinite(p.hbarChange24hPct);
  if (!feedsOk) {
    return {
      action: 'HOLD',
      amount: 0,
      reasons: ['Price feed incomplete (CoinGecko data missing) — refusing to trade blind.'],
      summary: 'HOLD — price feed incomplete.',
      decidedAt,
    };
  }
  // NOTE (verified 2026-12-02): on Hedera TESTNET the SaucerSwap pool price
  // does NOT track the real SAUCE market — the testnet pool holds ~75k HBAR
  // vs ~4.3M SAUCE, i.e. ~57 SAUCE/HBAR, while CoinGecko implies ~0.15.
  // Testnet tokens are play money with their own local price. So the
  // on-chain pool is used only as a liquidity/existence check, never as a
  // price oracle and never as a trade gate. Direction comes from CoinGecko
  // (the real market); execution price comes from the router quote with a
  // slippage cap. The divergence is logged for transparency.
  if (p.feedDivergencePct !== null && p.feedDivergencePct > CONFIG.maxFeedDivergencePct) {
    reasons.push(
      `Note: on-chain testnet pool price diverges ${fmt(p.feedDivergencePct, 0)}% from CoinGecko — expected on testnet (local play-money price); not a trade gate.`,
    );
  }

  // --- Take-profit branch (checked first: selling into strength) ---
  if (p.sauceChange24hPct >= CONFIG.takeProfitPct) {
    reasons.push(`SAUCE is up ${fmt(p.sauceChange24hPct)}% in 24h (>= +${CONFIG.takeProfitPct}% take-profit line).`);
    if (sauceBalance < CONFIG.minSauceToSell) {
      reasons.push(`SAUCE balance ${fmt(sauceBalance, 0)} is below the ${CONFIG.minSauceToSell} minimum to sell — holding.`);
      return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — take-profit signal but balance too small.', decidedAt };
    }
    if (secondsSinceLastTrade < CONFIG.minSecondsBetweenTrades) {
      reasons.push(`Cooldown: last trade ${Math.round(secondsSinceLastTrade)}s ago (< ${CONFIG.minSecondsBetweenTrades}s).`);
      return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — cooling down after last trade.', decidedAt };
    }
    const amount = sauceBalance * CONFIG.takeProfitFraction;
    reasons.push(`Selling ${CONFIG.takeProfitFraction * 100}% of SAUCE holdings (${fmt(amount, 0)} SAUCE) to lock in the move.`);
    return { action: 'SELL_SAUCE', amount, reasons, summary: `SELL ${fmt(amount, 0)} SAUCE (take-profit).`, decidedAt };
  }

  // --- Dip-buy branch ---
  if (p.sauceChange24hPct <= CONFIG.dipThresholdPct) {
    reasons.push(`SAUCE is down ${fmt(p.sauceChange24hPct)}% in 24h (<= ${CONFIG.dipThresholdPct}% dip line).`);
    if (p.hbarChange24hPct < CONFIG.crashGuardPct) {
      reasons.push(`Crash guard: HBAR itself is down ${fmt(p.hbarChange24hPct)}% in 24h (< ${CONFIG.crashGuardPct}%) — broad sell-off, not a dip. No buy.`);
      return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — crash guard tripped.', decidedAt };
    }
    reasons.push(`HBAR is ${fmt(p.hbarChange24hPct)}% in 24h — no broad crash, dip looks isolated.`);
    if (secondsSinceLastTrade < CONFIG.minSecondsBetweenTrades) {
      reasons.push(`Cooldown: last trade ${Math.round(secondsSinceLastTrade)}s ago (< ${CONFIG.minSecondsBetweenTrades}s).`);
      return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — cooling down after last trade.', decidedAt };
    }
    const remainingBudget = CONFIG.maxDailyHbar - spentTodayHbar;
    if (remainingBudget <= 0) {
      reasons.push(`Daily budget exhausted (${fmt(spentTodayHbar, 1)} / ${CONFIG.maxDailyHbar} HBAR spent today).`);
      return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — daily budget exhausted.', decidedAt };
    }
    const size = Math.min(CONFIG.baseBuyHbar, CONFIG.maxTradeHbar, remainingBudget, hbarBalance);
    if (size <= 0) {
      reasons.push('No spendable HBAR for a buy.');
      return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — no spendable HBAR.', decidedAt };
    }
    if (size < CONFIG.baseBuyHbar) {
      reasons.push(`Buy sized down to ${fmt(size, 1)} HBAR by guardrails (budget/balance).`);
    }
    reasons.push(`Buying ${fmt(size, 1)} HBAR worth of SAUCE (smart-DCA on the dip).`);
    return { action: 'BUY_SAUCE', amount: size, reasons, summary: `BUY ${fmt(size, 1)} HBAR -> SAUCE (dip-DCA).`, decidedAt };
  }

  // --- No signal ---
  reasons.push(
    `SAUCE 24h ${fmt(p.sauceChange24hPct)}% is inside the no-trade band (${CONFIG.dipThresholdPct}% .. +${CONFIG.takeProfitPct}%). No signal.`,
  );
  return { action: 'HOLD', amount: 0, reasons, summary: 'HOLD — no signal.', decidedAt };
}
