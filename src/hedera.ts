// Hedera native operations via @hiero-ledger/sdk (testnet only):
// balances, token association (needed before receiving SAUCE), HCS topics.
import {
  Client,
  PrivateKey,
  TokenAssociateTransaction,
  TopicCreateTransaction,
  TopicMessageSubmitTransaction,
} from '@hiero-ledger/sdk';
import { CONFIG } from './config.js';

export function makeClient(): Client {
  const key = PrivateKey.fromStringECDSA(CONFIG.operatorKey);
  return Client.forTestnet().setOperator(CONFIG.operatorId, key);
}

export interface Balances {
  hbar: number;
  sauce: number;
  sauceAssociated: boolean;
}

export async function getBalances(_client: Client): Promise<Balances> {
  // AccountBalanceQuery was removed in @hiero-ledger/sdk 2.91 (deprecated
  // error at runtime) — balances come from the mirror node REST API instead.
  // The mirror node also lists associated token balances, so SAUCE and its
  // association state come from the same call.
  const res = await fetch(`${CONFIG.mirrorNodeUrl}/api/v1/accounts/${CONFIG.operatorId}`);
  if (!res.ok) throw new Error(`Mirror node HTTP ${res.status} fetching balances.`);
  const data = (await res.json()) as {
    balance?: { balance?: number; tokens?: Array<{ token_id: string; balance: number }> };
  };
  const hbar = Number(data.balance?.balance ?? 0) / 1e8;
  const tokens = data.balance?.tokens ?? [];
  const sauceEntry = tokens.find((t) => t.token_id === CONFIG.saucer.sauceTokenId);
  const sauce = sauceEntry ? Number(sauceEntry.balance) / 1e6 : 0;
  const sauceAssociated = sauceEntry !== undefined;
  return { hbar, sauce, sauceAssociated };
}

export async function associateSauce(client: Client): Promise<string> {
  const tx = await new TokenAssociateTransaction()
    .setAccountId(CONFIG.operatorId)
    .setTokenIds([CONFIG.saucer.sauceTokenId])
    .setMaxTransactionFee(2)
    .execute(client);
  const receipt = await tx.getReceipt(client);
  return receipt.status.toString();
}

export async function createAuditTopic(client: Client, memo: string): Promise<string> {
  const tx = await new TopicCreateTransaction()
    .setTopicMemo(memo)
    .setMaxTransactionFee(2)
    .execute(client);
  const receipt = await tx.getReceipt(client);
  const topicId = receipt.topicId;
  if (!topicId) throw new Error('Topic creation returned no topic id.');
  return topicId.toString();
}

export async function submitAuditMessage(
  client: Client,
  topicId: string,
  message: string,
): Promise<{ txId: string; sequence: string }> {
  const tx = await new TopicMessageSubmitTransaction()
    .setTopicId(topicId)
    .setMessage(message)
    .setMaxTransactionFee(2)
    .execute(client);
  const receipt = await tx.getReceipt(client);
  return { txId: tx.transactionId.toString(), sequence: receipt.topicSequenceNumber?.toString() ?? '?' };
}

export function hashscanTx(txId: string): string {
  // Hedera tx ids look like 0.0.123@1234567890.000000000 — HashScan wants them verbatim.
  return `${CONFIG.hashscanBase}/transaction/${encodeURIComponent(txId)}`;
}
export function hashscanTopic(topicId: string): string {
  return `${CONFIG.hashscanBase}/topic/${topicId}`;
}
export function hashscanAccount(accountId: string): string {
  return `${CONFIG.hashscanBase}/account/${accountId}`;
}
