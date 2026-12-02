// Resolves the Hedera account id for the faucet-funded EVM address and
// writes OPERATOR_ID into .env. Run after funding the address at the faucet.
// Uses the public mirror node — no keys needed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Wallet } from 'ethers';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const envPath = path.join(root, '.env');

function readEnv() {
  return fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
}
const env = readEnv();
const keyMatch = env.match(/^OPERATOR_KEY=(0x[0-9a-fA-F]{64})$/m);
if (!keyMatch) {
  console.error('OPERATOR_KEY not found in .env — run scripts/generate-key.mjs first.');
  process.exit(1);
}
const address = new Wallet(keyMatch[1]).address;
console.log('EVM address:', address);

const url = `https://testnet.mirrornode.hedera.com/api/v1/accounts/${address}`;
const res = await fetch(url);
if (res.status === 400 || res.status === 404) {
  // Mirror node returns 404 (path form) when no account exists for the address yet.
  console.error('No account for this address yet — fund it at the Hedera web faucet first, then re-run.');
  process.exit(1);
}
if (!res.ok) {
  console.error(`Mirror node HTTP ${res.status} — try again in a moment.`);
  process.exit(1);
}
const data = await res.json();
const account = data.account ? data : data.accounts?.[0];
if (!account) {
  console.error('No account found for this address yet — fund it at the Hedera web faucet first, then re-run.');
  process.exit(1);
}
console.log('Account id:', account.account, '| balance:', account.balance?.balance, 'tinybar');

const lines = env.split('\n').filter(Boolean);
const i = lines.findIndex((l) => l.startsWith('OPERATOR_ID='));
if (i >= 0) lines[i] = `OPERATOR_ID=${account.account}`;
else lines.push(`OPERATOR_ID=${account.account}`);
fs.writeFileSync(envPath, lines.join('\n') + '\n', { mode: 0o600 });
fs.chmodSync(envPath, 0o600);
console.log(`OPERATOR_ID=${account.account} written to .env`);
