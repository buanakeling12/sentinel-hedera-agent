// Guardrails — hard limits the agent can never exceed, whatever the decision says.
// Every check returns a reason string when it blocks, so a blocked trade is
// still fully explainable in the audit trail.
import { CONFIG } from './config.js';
import type { Action } from './decision.js';

export interface GuardrailState {
  spentTodayHbar: number;
  secondsSinceLastTrade: number;
  hbarBalance: number;
  sauceBalance: number;
}

export interface GuardrailVerdict {
  allowed: boolean;
  /** Size after guardrail clamping (HBAR for BUY, SAUCE for SELL). */
  size: number;
  blockedBy: string[];
  /** True when a human must approve before execution. */
  needsHumanApproval: boolean;
}

export function checkGuardrails(action: Action, requested: number, s: GuardrailState): GuardrailVerdict {
  const blockedBy: string[] = [];
  let size = requested;

  if (action === 'HOLD') return { allowed: false, size: 0, blockedBy: ['No trade decided.'], needsHumanApproval: false };

  if (s.secondsSinceLastTrade < CONFIG.minSecondsBetweenTrades) {
    blockedBy.push(`Cooldown: ${Math.round(s.secondsSinceLastTrade)}s since last trade (min ${CONFIG.minSecondsBetweenTrades}s).`);
  }

  if (action === 'BUY_SAUCE') {
    if (size > CONFIG.maxTradeHbar) {
      size = CONFIG.maxTradeHbar;
      blockedBy.push(`Clamped to max per-trade ${CONFIG.maxTradeHbar} HBAR.`);
    }
    const remaining = CONFIG.maxDailyHbar - s.spentTodayHbar;
    if (remaining <= 0) blockedBy.push(`Daily budget exhausted (${s.spentTodayHbar}/${CONFIG.maxDailyHbar} HBAR).`);
    else if (size > remaining) {
      size = remaining;
      blockedBy.push(`Clamped to remaining daily budget ${remaining} HBAR.`);
    }
    if (size > s.hbarBalance) {
      size = Math.max(0, s.hbarBalance);
      blockedBy.push('Clamped to available HBAR balance.');
    }
    if (size <= 0) blockedBy.push('Nothing spendable after limits.');
  }

  if (action === 'SELL_SAUCE') {
    if (size > s.sauceBalance) {
      size = Math.max(0, s.sauceBalance);
      blockedBy.push('Clamped to available SAUCE balance.');
    }
    if (size <= 0) blockedBy.push('No SAUCE to sell.');
  }

  const needsHumanApproval =
    CONFIG.humanApprovalRequired && action === 'BUY_SAUCE' && requested > CONFIG.maxTradeHbar;

  // A clamp is not a block; only hard blocks stop execution.
  const hardBlocked = blockedBy.some((b) => b.includes('exhausted') || b.includes('Nothing spendable') || b.includes('No SAUCE') || b.includes('Cooldown'));
  return { allowed: !hardBlocked && size > 0, size, blockedBy, needsHumanApproval };
}
