// SaucerSwap V1 execution on Hedera testnet via ethers (EVM side).
// Router: 0.0.19264 (0x...4b40). Path: WHBAR token -> SAUCE token.
// The operator key is ECDSA, so the same key signs EVM transactions.
import { Contract, JsonRpcProvider, Wallet, parseUnits, parseEther, formatUnits } from 'ethers';
import { CONFIG } from './config.js';

const ROUTER_ABI = [
  'function getAmountsOut(uint amountIn, address[] memory path) view returns (uint[] memory amounts)',
  'function swapExactETHForTokens(uint amountOutMin, address[] memory path, address to, uint deadline) payable returns (uint[] memory amounts)',
  'function swapExactTokensForETH(uint amountIn, uint amountOutMin, address[] memory path, address to, uint deadline) returns (uint[] memory amounts)',
];

export interface Quote {
  amountInHbar: number;
  expectedSauceOut: number;
  minSauceOut: number; // after slippage cap
}

export async function quoteBuySauce(amountInHbar: number): Promise<Quote> {
  const provider = new JsonRpcProvider(CONFIG.rpcUrl);
  const router = new Contract(CONFIG.saucer.routerAddress, ROUTER_ABI, provider);
  // WHBAR has 8 decimals, so TOKEN amounts in router calls use 8 decimals:
  // 10 HBAR = 10 * 1e8 WHBAR units. NEVER use parseEther (18 decimals) for
  // token amounts — it would overstate them by 1e10.
  // NOTE: the tx `value` field below is DIFFERENT — ethers expects wei, and
  // on Hedera 1 HBAR = 1e18 wei (1 tinybar = 1e10 wei), so value uses
  // parseEther. Mixing the two up sends 0.1 tinybar and the relay rejects it.
  const amounts: bigint[] = await router.getAmountsOut(parseUnits(String(amountInHbar), 8), [
    CONFIG.saucer.whbarTokenAddress,
    CONFIG.saucer.sauceTokenAddress,
  ]);
  const expectedSauceOut = Number(formatUnits(amounts[1], 6));
  const minSauceOut = expectedSauceOut * (1 - CONFIG.maxSlippageBps / 10_000);
  return { amountInHbar, expectedSauceOut, minSauceOut };
}

export async function executeBuySauce(
  amountInHbar: number,
  minSauceOut: number,
): Promise<{ txHash: string; explorerUrl: string }> {
  const provider = new JsonRpcProvider(CONFIG.rpcUrl);
  const wallet = new Wallet(CONFIG.operatorKey, provider);
  const router = new Contract(CONFIG.saucer.routerAddress, ROUTER_ABI, wallet);
  const deadline = Math.floor(Date.now() / 1000) + 600;
  const minOut = BigInt(Math.floor(minSauceOut * 1e6));
  const tx = await router.swapExactETHForTokens(minOut, [
    CONFIG.saucer.whbarTokenAddress,
    CONFIG.saucer.sauceTokenAddress,
  ], wallet.address, deadline, { value: parseEther(String(amountInHbar)), gasLimit: 1_500_000 });
  const receipt = await tx.wait();
  if (receipt.status !== 1) throw new Error(`Swap tx reverted: ${tx.hash}`);
  return { txHash: tx.hash, explorerUrl: `${CONFIG.hashscanBase}/transaction/${tx.hash}` };
}

export async function executeSellSauce(
  sauceAmount: number,
  minHbarOut: number,
): Promise<{ txHash: string; explorerUrl: string }> {
  const provider = new JsonRpcProvider(CONFIG.rpcUrl);
  const wallet = new Wallet(CONFIG.operatorKey, provider);
  const router = new Contract(CONFIG.saucer.routerAddress, ROUTER_ABI, wallet);
  const deadline = Math.floor(Date.now() / 1000) + 600;
  // NOTE: selling SAUCE needs a prior ERC-20 approve of the router for the
  // SAUCE amount. approve() is a separate tx; see approveSauce().
  const tx = await router.swapExactTokensForETH(
    BigInt(Math.floor(sauceAmount * 1e6)),
    parseUnits(String(minHbarOut), 8),
    [CONFIG.saucer.sauceTokenAddress, CONFIG.saucer.whbarTokenAddress],
    wallet.address,
    deadline,
    { gasLimit: 1_500_000 },
  );
  const receipt = await tx.wait();
  if (receipt.status !== 1) throw new Error(`Sell tx reverted: ${tx.hash}`);
  return { txHash: tx.hash, explorerUrl: `${CONFIG.hashscanBase}/transaction/${tx.hash}` };
}

const ERC20_ABI = ['function approve(address spender, uint256 amount) returns (bool)'];

export async function approveSauce(amount: number): Promise<string> {
  const provider = new JsonRpcProvider(CONFIG.rpcUrl);
  const wallet = new Wallet(CONFIG.operatorKey, provider);
  const sauce = new Contract(CONFIG.saucer.sauceTokenAddress, ERC20_ABI, wallet);
  const tx = await sauce.approve(CONFIG.saucer.routerAddress, BigInt(Math.floor(amount * 1e6)), { gasLimit: 500_000 });
  const receipt = await tx.wait();
  if (receipt.status !== 1) throw new Error(`Approve tx reverted: ${tx.hash}`);
  return tx.hash;
}
