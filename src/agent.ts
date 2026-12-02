// Sentinel agent — one sense → decide → guard → act → audit cycle.
import { CONFIG, assertOperator } from './config.js';
import { fetchPrices } from './price.js';
import { decide } from './decision.js';
import { checkGuardrails } from './guardrails.js';
import { makeClient, getBalances, associateSauce } from './hedera.js';
import { quoteBuySauce, executeBuySauce, executeSellSauce, approveSauce } from './swap.js';
import { publishAudit, identityRecord, appendEvidenceLine } from './audit.js';
import { loadState, saveState, secondsSinceLastTrade } from './state.js';

export interface CycleResult {
  decision: ReturnType<typeof decide>;
  executed: boolean;
  txHash?: string;
  explorerUrl?: string;
  auditTxId?: string | null;
  note: string;
}

export async function runCycle(opts: { dryRun: boolean }): Promise<CycleResult> {
  const dryRun = opts.dryRun || CONFIG.mode !== 'live';
  const state = loadState();
  const prices = await fetchPrices();

  assertOperator();
  const client = makeClient();
  let balances;
  try {
    balances = await getBalances(client);
  } finally {
    client.close();
  }

  const decision = decide({
    prices,
    sauceBalance: balances.sauce,
    hbarBalance: balances.hbar,
    spentTodayHbar: state.spentTodayHbar,
    secondsSinceLastTrade: secondsSinceLastTrade(state),
  });

  console.log(`\n[${decision.decidedAt}] ${decision.summary}`);
  for (const r of decision.reasons) console.log(`  - ${r}`);
  console.log(`  prices: HBAR $${prices.hbarUsd} (${prices.hbarChange24hPct.toFixed(2)}% 24h) | SAUCE $${prices.sauceUsd} (${prices.sauceChange24hPct.toFixed(2)}% 24h) | source ${prices.source}`);
  if (prices.onChainSaucePerHbar !== null) {
    console.log(`  on-chain: ${prices.onChainSaucePerHbar.toFixed(2)} SAUCE/HBAR (divergence ${prices.feedDivergencePct?.toFixed(2) ?? '?'}%)`);
  }
  console.log(`  balances: ${balances.hbar.toFixed(2)} HBAR, ${balances.sauce.toFixed(0)} SAUCE (associated: ${balances.sauceAssociated})`);

  // Always audit the decision (local log; HCS too when a topic exists).
  const audit = await publishAudit({
    agent: 'Sentinel',
    version: '0.1.0',
    type: 'DECISION',
    timestamp: decision.decidedAt,
    decision,
    prices,
  });

  if (decision.action === 'HOLD') {
    return { decision, executed: false, auditTxId: audit?.txId ?? null, note: 'HOLD — no execution.' };
  }

  const verdict = checkGuardrails(decision.action, decision.amount, {
    spentTodayHbar: state.spentTodayHbar,
    secondsSinceLastTrade: secondsSinceLastTrade(state),
    hbarBalance: balances.hbar,
    sauceBalance: balances.sauce,
  });
  if (!verdict.allowed) {
    const note = `BLOCKED by guardrails: ${verdict.blockedBy.join(' ')}`;
    console.log(`  ${note}`);
    await publishAudit({
      agent: 'Sentinel', version: '0.1.0', type: 'BLOCKED',
      timestamp: new Date().toISOString(), decision, prices, note,
    });
    return { decision, executed: false, auditTxId: audit?.txId ?? null, note };
  }
  if (verdict.needsHumanApproval) {
    const note = 'Human approval required for this size — NOT executed. Set HUMAN_APPROVAL_REQUIRED=false or approve manually.';
    console.log(`  ${note}`);
    return { decision, executed: false, auditTxId: audit?.txId ?? null, note };
  }
  if (dryRun) {
    const note = `DRY RUN — would execute ${decision.action} ${verdict.size} (live mode off).`;
    console.log(`  ${note}`);
    return { decision, executed: false, auditTxId: audit?.txId ?? null, note };
  }

  // --- LIVE execution (testnet only) ---
  let txHash = '';
  let explorerUrl = '';
  if (decision.action === 'BUY_SAUCE') {
    if (!balances.sauceAssociated) {
      console.log('  associating SAUCE token with the account first...');
      const status = await associateSauce(makeClient());
      console.log(`  association status: ${status}`);
    }
    const quote = await quoteBuySauce(verdict.size);
    console.log(`  quote: ${quote.amountInHbar} HBAR -> ~${quote.expectedSauceOut.toFixed(0)} SAUCE (min ${quote.minSauceOut.toFixed(0)} after ${CONFIG.maxSlippageBps / 100}% slippage cap)`);
    const res = await executeBuySauce(verdict.size, quote.minSauceOut);
    txHash = res.txHash;
    explorerUrl = res.explorerUrl;
    state.spentTodayHbar += verdict.size;
  } else {
    // SELL_SAUCE: approve router, then swap SAUCE -> HBAR.
    const approveTx = await approveSauce(verdict.size);
    console.log(`  approve tx: ${approveTx}`);
    const res = await executeSellSauce(verdict.size, 0);
    txHash = res.txHash;
    explorerUrl = res.explorerUrl;
  }
  state.lastTradeAt = new Date().toISOString();
  state.tradesToday += 1;
  saveState(state);

  const note = `EXECUTED ${decision.action} ${verdict.size} — tx ${txHash}`;
  console.log(`  ${note}\n  ${explorerUrl}`);
  const execAudit = await publishAudit({
    agent: 'Sentinel', version: '0.1.0', type: 'EXECUTION',
    timestamp: new Date().toISOString(), decision, prices,
    execution: { action: decision.action, amount: verdict.size, txHash, explorerUrl },
  });
  appendEvidenceLine('transactions.md', `- ${new Date().toISOString()} — ${decision.action} ${verdict.size} — [${txHash}](${explorerUrl})`);
  return { decision, executed: true, txHash, explorerUrl, auditTxId: execAudit?.txId ?? audit?.txId ?? null, note };
}

export async function publishIdentity(): Promise<void> {
  const res = await publishAudit(identityRecord());
  console.log(res ? `Identity published to HCS: ${res.txId}\nTopic: ${res.topicUrl}` : 'Identity recorded locally (no HCS_TOPIC_ID yet).');
}
