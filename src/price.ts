// Live price feeds: CoinGecko (primary) + SaucerSwap V1 pool reserves (on-chain cross-check).
import { Contract, JsonRpcProvider, formatUnits } from 'ethers';
import { CONFIG } from './config.js';

export interface PriceSnapshot {
  timestamp: string;
  hbarUsd: number;
  hbarChange24hPct: number;
  sauceUsd: number;
  sauceChange24hPct: number;
  /** SAUCE price in HBAR implied by the on-chain WHBAR/SAUCE pool, if readable. */
  onChainSaucePerHbar: number | null;
  /** |coingecko - onchain| / coingecko, in percent, if both available. */
  feedDivergencePct: number | null;
  source: 'coingecko+onchain' | 'coingecko-only' | 'onchain-only';
}

const PAIR_ABI = [
  'function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)',
  'function token0() view returns (address)',
  'function token1() view returns (address)',
];
const FACTORY_ABI = ['function getPair(address,address) view returns (address)'];

interface CoinGeckoResponse {
  'hedera-hashgraph': { usd: number; usd_24h_change: number };
  saucerswap: { usd: number; usd_24h_change: number };
}

async function fetchCoinGecko(): Promise<CoinGeckoResponse> {
  const res = await fetch(CONFIG.coingeckoUrl, {
    headers: { accept: 'application/json', 'user-agent': 'sentinel-hedera-agent/0.1' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`CoinGecko HTTP ${res.status}`);
  return (await res.json()) as CoinGeckoResponse;
}

/** Reads the WHBAR/SAUCE V1 pair reserves and returns SAUCE per 1 HBAR. */
async function fetchOnChainSaucePerHbar(): Promise<number | null> {
  try {
    const provider = new JsonRpcProvider(CONFIG.rpcUrl);
    const factory = new Contract(CONFIG.saucer.factoryAddress, FACTORY_ABI, provider);
    const pairAddress: string = await factory.getPair(
      CONFIG.saucer.whbarTokenAddress,
      CONFIG.saucer.sauceTokenAddress,
    );
    if (!pairAddress || pairAddress === '0x0000000000000000000000000000000000000000') return null;
    const pair = new Contract(pairAddress, PAIR_ABI, provider);
    const [token0, reserves] = await Promise.all([pair.token0(), pair.getReserves()]);
    const [r0, r1] = [reserves[0], reserves[1]] as [bigint, bigint];
    const whbarIsToken0 =
      token0.toLowerCase() === CONFIG.saucer.whbarTokenAddress.toLowerCase();
    // WHBAR has 8 decimals, SAUCE has 6.
    const whbarReserve = Number(formatUnits(whbarIsToken0 ? r0 : r1, 8));
    const sauceReserve = Number(formatUnits(whbarIsToken0 ? r1 : r0, 6));
    if (whbarReserve <= 0 || sauceReserve <= 0) return null;
    return sauceReserve / whbarReserve; // SAUCE per 1 HBAR
  } catch {
    return null;
  }
}

export async function fetchPrices(): Promise<PriceSnapshot> {
  const [cg, onChain] = await Promise.allSettled([fetchCoinGecko(), fetchOnChainSaucePerHbar()]);
  if (cg.status === 'rejected' && onChain.status === 'rejected') {
    throw new Error('All price feeds failed (CoinGecko + on-chain).');
  }
  const timestamp = new Date().toISOString();
  let hbarUsd = NaN;
  let hbarChange24hPct = NaN;
  let sauceUsd = NaN;
  let sauceChange24hPct = NaN;
  if (cg.status === 'fulfilled') {
    hbarUsd = cg.value['hedera-hashgraph'].usd;
    hbarChange24hPct = cg.value['hedera-hashgraph'].usd_24h_change;
    sauceUsd = cg.value.saucerswap.usd;
    sauceChange24hPct = cg.value.saucerswap.usd_24h_change;
  }
  const onChainSaucePerHbar = onChain.status === 'fulfilled' ? onChain.value : null;

  // CoinGecko drives direction (real market momentum). The on-chain pool
  // is a liquidity/existence cross-check only — on testnet its price does
  // NOT track the real market (see decision.ts note), so divergence never
  // blocks a trade; it is logged for transparency.
  let feedDivergencePct: number | null = null;
  if (onChainSaucePerHbar !== null && Number.isFinite(sauceUsd) && Number.isFinite(hbarUsd) && hbarUsd > 0) {
    const cgSaucePerHbar = sauceUsd / hbarUsd;
    feedDivergencePct = (Math.abs(cgSaucePerHbar - onChainSaucePerHbar) / cgSaucePerHbar) * 100;
  }
  const source =
    cg.status === 'fulfilled' && onChainSaucePerHbar !== null
      ? 'coingecko+onchain'
      : cg.status === 'fulfilled'
        ? 'coingecko-only'
        : 'onchain-only';
  return {
    timestamp,
    hbarUsd,
    hbarChange24hPct,
    sauceUsd,
    sauceChange24hPct,
    onChainSaucePerHbar,
    feedDivergencePct,
    source,
  };
}
