// Persistent agent state (local only, no secrets): daily spend + last trade time.
// Resets the daily budget at UTC midnight.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export interface AgentState {
  dateUtc: string; // YYYY-MM-DD
  spentTodayHbar: number;
  lastTradeAt: string | null; // ISO timestamp
  tradesToday: number;
}

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const statePath = path.join(root, 'evidence', 'state.json');

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function loadState(): AgentState {
  const fresh: AgentState = { dateUtc: todayUtc(), spentTodayHbar: 0, lastTradeAt: null, tradesToday: 0 };
  try {
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8')) as AgentState;
    if (raw.dateUtc !== todayUtc()) return fresh; // new day: budget resets
    return { ...fresh, ...raw, dateUtc: todayUtc() };
  } catch {
    return fresh;
  }
}

export function saveState(state: AgentState): void {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n');
}

export function secondsSinceLastTrade(state: AgentState): number {
  if (!state.lastTradeAt) return Infinity;
  return (Date.now() - new Date(state.lastTradeAt).getTime()) / 1000;
}
