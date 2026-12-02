// Sentinel configuration — all values from env with safe testnet defaults.
// TESTNET ONLY. Nothing in this file may point at mainnet.
import 'dotenv/config';

function num(name: string, def: number): number {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  const n = Number(v);
  return Number.isFinite(n) ? n : def;
}
function bool(name: string, def: boolean): boolean {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  return v.toLowerCase() === 'true';
}

export const CONFIG = {
  // Hedera testnet (chain id 296)
  network: 'testnet' as const,
  rpcUrl: 'https://testnet.hashio.io/api',
  mirrorNodeUrl: 'https://testnet.mirrornode.hedera.com',
  hashscanBase: 'https://hashscan.io/testnet',

  operatorId: process.env.OPERATOR_ID ?? '',
  operatorKey: process.env.OPERATOR_KEY ?? '',
  hcsTopicId: process.env.HCS_TOPIC_ID ?? '',

  // SaucerSwap testnet — official contract IDs, see RESEARCH.md
  saucer: {
    routerId: '0.0.19264', // V1 Router V3
    routerAddress: '0x0000000000000000000000000000000000004b40',
    factoryId: '0.0.9959',
    factoryAddress: '0x00000000000000000000000000000000000026E7',
    whbarTokenId: '0.0.15058',
    whbarTokenAddress: '0x0000000000000000000000000000000000003aD2',
    sauceTokenId: '0.0.1183558',
    sauceTokenAddress: '0x0000000000000000000000000000000000120f46',
  },

  // Price feeds
  coingeckoUrl:
    'https://api.coingecko.com/api/v3/simple/price?ids=hedera-hashgraph,saucerswap&vs_currencies=usd&include_24hr_change=true',

  // Guardrails (HBAR). Env overrides; see .env.example.
  maxTradeHbar: num('MAX_TRADE_HBAR', 20),
  maxDailyHbar: num('MAX_DAILY_HBAR', 50),
  minSecondsBetweenTrades: num('MIN_SECONDS_BETWEEN_TRADES', 600),
  maxSlippageBps: num('MAX_SLIPPAGE_BPS', 200),
  humanApprovalRequired: bool('HUMAN_APPROVAL_REQUIRED', false),

  // "live" executes real testnet swaps; "dry" only logs what it would do.
  mode: (process.env.MODE ?? 'dry').toLowerCase() === 'live' ? 'live' : 'dry',

  // Decision thresholds (percent)
  dipThresholdPct: -2, // SAUCE 24h change at or below this => dip candidate
  crashGuardPct: -5, // HBAR 24h change below this => market crash, do not buy
  takeProfitPct: 8, // SAUCE 24h change at or above this => take-profit candidate
  maxFeedDivergencePct: 3, // on-chain vs CoinGecko price must agree within this
  baseBuyHbar: 10, // default size of a dip buy (bounded by guardrails)
  takeProfitFraction: 0.25, // fraction of SAUCE holdings sold on take-profit
  minSauceToSell: 500, // minimum SAUCE balance before a take-profit is considered
} as const;

export function assertOperator(): void {
  if (!CONFIG.operatorId) throw new Error('OPERATOR_ID is not set in .env (fund the faucet address first, then run scripts/resolve-account.mjs).');
  if (!CONFIG.operatorKey) throw new Error('OPERATOR_KEY is not set in .env.');
}
