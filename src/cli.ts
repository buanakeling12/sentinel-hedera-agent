// Sentinel CLI.
//   npm run price              — live HBAR/SAUCE prices (no keys needed)
//   npm run decide             — fetch prices, print the decision (no execution)
//   npm run balance            — testnet balances (needs .env)
//   npm run run                — one full cycle (dry unless MODE=live)
//   npm run run:loop           — cycle every 10 min until stopped
//   npm run audit -- --init    — create the HCS audit topic, print its id
//   npm run audit -- --identity— publish the agent identity record to HCS
import { CONFIG, assertOperator } from './config.js';
import { fetchPrices } from './price.js';
import { decide } from './decision.js';
import { makeClient, getBalances, createAuditTopic, hashscanTopic, hashscanAccount } from './hedera.js';
import { runCycle, publishIdentity } from './agent.js';
import { loadState, secondsSinceLastTrade } from './state.js';

const args = process.argv.slice(2);
const cmd = args[0] ?? 'help';

function usage(): void {
  console.log(`Sentinel — smart-DCA DeFi agent on Hedera testnet
Usage:
  price                 live HBAR/SAUCE prices (CoinGecko + on-chain pool)
  decide                evaluate the decision rules (no execution)
  balance               testnet HBAR/SAUCE balances
  run --once            one sense-decide-act-audit cycle (dry unless MODE=live)
  run --loop            repeat the cycle every 10 minutes
  audit --init          create the HCS audit topic (prints topic id for .env)
  audit --identity      publish the agent identity record to the HCS topic
Mode: ${CONFIG.mode} (set MODE=live in .env to execute real testnet swaps)`);
}

async function showPrices(): Promise<void> {
  const p = await fetchPrices();
  console.log(JSON.stringify(p, null, 2));
}

async function showDecision(): Promise<void> {
  const prices = await fetchPrices();
  let balances = { hbar: 100, sauce: 0 };
  if (CONFIG.operatorId && CONFIG.operatorKey) {
    const client = makeClient();
    try {
      balances = await getBalances(client);
    } finally {
      client.close();
    }
  } else {
    console.log('(no operator in .env yet — simulating with 100 HBAR / 0 SAUCE)');
  }
  const state = loadState();
  const d = decide({
    prices,
    sauceBalance: balances.sauce,
    hbarBalance: balances.hbar,
    spentTodayHbar: state.spentTodayHbar,
    secondsSinceLastTrade: secondsSinceLastTrade(state),
  });
  console.log(d.summary);
  for (const r of d.reasons) console.log(`- ${r}`);
}

async function showBalance(): Promise<void> {
  assertOperator();
  const client = makeClient();
  try {
    const b = await getBalances(client);
    console.log(`Account: ${CONFIG.operatorId} — ${hashscanAccount(CONFIG.operatorId)}`);
    console.log(`HBAR:  ${b.hbar.toFixed(4)}`);
    console.log(`SAUCE: ${b.sauce.toFixed(2)} (associated: ${b.sauceAssociated})`);
  } finally {
    client.close();
  }
}

async function auditInit(): Promise<void> {
  assertOperator();
  const client = makeClient();
  try {
    const topicId = await createAuditTopic(client, 'Sentinel agent decision audit trail (ETHGlobal Agentic Markets)');
    console.log(`HCS audit topic created: ${topicId}`);
    console.log(`Add to .env: HCS_TOPIC_ID=${topicId}`);
    console.log(`View: ${hashscanTopic(topicId)}`);
  } finally {
    client.close();
  }
}

async function main(): Promise<void> {
  if (cmd === 'price') await showPrices();
  else if (cmd === 'decide') await showDecision();
  else if (cmd === 'balance') await showBalance();
  else if (cmd === 'run' && args.includes('--once')) await runCycle({ dryRun: CONFIG.mode !== 'live' });
  else if (cmd === 'run' && args.includes('--loop')) {
    console.log('Loop mode: one cycle every 10 minutes. Ctrl+C to stop.');
    for (;;) {
      try {
        await runCycle({ dryRun: CONFIG.mode !== 'live' });
      } catch (e) {
        console.error('Cycle failed:', (e as Error).message);
      }
      await new Promise((r) => setTimeout(r, 10 * 60 * 1000));
    }
  } else if (cmd === 'audit' && args.includes('--init')) await auditInit();
  else if (cmd === 'audit' && args.includes('--identity')) await publishIdentity();
  else usage();
}

main().catch((e: unknown) => {
  console.error('Error:', (e as Error).message);
  process.exit(1);
});
