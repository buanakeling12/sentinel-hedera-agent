// HCS audit trail — every decision (and every execution) is published as a
// signed JSON message to the agent's HCS topic, and mirrored to a local
// evidence log. Anyone can replay the agent's reasoning from HashScan.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG, assertOperator } from './config.js';
import { makeClient, submitAuditMessage, hashscanTopic } from './hedera.js';
import type { Decision } from './decision.js';
import type { PriceSnapshot } from './price.js';

export interface AuditRecord {
  agent: string;
  version: string;
  type: 'IDENTITY' | 'DECISION' | 'EXECUTION' | 'BLOCKED';
  timestamp: string;
  decision?: Decision;
  prices?: PriceSnapshot;
  execution?: { action: string; amount: number; txHash?: string; explorerUrl?: string; note?: string };
  note?: string;
}

const AGENT_NAME = 'Sentinel';
const AGENT_VERSION = '0.1.0';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const evidenceDir = path.join(root, 'evidence');
const decisionsLog = path.join(evidenceDir, 'decisions.jsonl');

export function identityRecord(): AuditRecord {
  return {
    agent: AGENT_NAME,
    version: AGENT_VERSION,
    type: 'IDENTITY',
    timestamp: new Date().toISOString(),
    note:
      'Sentinel is a smart-DCA DeFi agent on Hedera testnet. It watches live HBAR/SAUCE ' +
      'prices, applies a transparent published rule set (see README), executes at most ' +
      'one guarded swap per cycle on SaucerSwap testnet, and logs every decision here. ' +
      'Operator: ' + CONFIG.operatorId + '. Policy: max ' + CONFIG.maxTradeHbar +
      ' HBAR/trade, max ' + CONFIG.maxDailyHbar + ' HBAR/day, slippage cap ' +
      (CONFIG.maxSlippageBps / 100) + '%. No mainnet funds, ever.',
  };
}

export async function publishAudit(record: AuditRecord): Promise<{ txId: string; topicUrl: string } | null> {
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.appendFileSync(decisionsLog, JSON.stringify(record) + '\n');
  if (!CONFIG.hcsTopicId) return null; // topic not created yet; local log only
  assertOperator();
  const client = makeClient();
  try {
    const { txId } = await submitAuditMessage(client, CONFIG.hcsTopicId, JSON.stringify(record));
    return { txId, topicUrl: hashscanTopic(CONFIG.hcsTopicId) };
  } finally {
    client.close();
  }
}

export function appendEvidenceLine(filename: string, line: string): void {
  fs.mkdirSync(evidenceDir, { recursive: true });
  fs.appendFileSync(path.join(evidenceDir, filename), line + '\n');
}
