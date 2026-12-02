// Generates a fresh ECDSA keypair for the Sentinel testnet agent.
// Writes the private key into .env (mode 600) ONLY if .env has no OPERATOR_KEY yet.
// The EVM address is printed so it can be funded via the Hedera web faucet.
// TESTNET ONLY — never use this key on mainnet.
import { Wallet } from 'ethers';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const envPath = path.join(root, '.env');

let env = '';
if (fs.existsSync(envPath)) {
  env = fs.readFileSync(envPath, 'utf8');
  if (/^OPERATOR_KEY=\S/m.test(env)) {
    console.log('OPERATOR_KEY already set in .env — not overwriting.');
    process.exit(0);
  }
}

const wallet = Wallet.createRandom();
const key = wallet.privateKey; // 0x-prefixed, 64 hex chars
const address = wallet.address;

const lines = env.split('\n').filter(Boolean);
const upsert = (k, v) => {
  const i = lines.findIndex((l) => l.startsWith(k + '='));
  if (i >= 0) lines[i] = `${k}=${v}`;
  else lines.push(`${k}=${v}`);
};
upsert('OPERATOR_KEY', key);
upsert('OPERATOR_ID', ''); // filled in after the faucet creates the account
fs.writeFileSync(envPath, lines.join('\n') + '\n', { mode: 0o600 });
fs.chmodSync(envPath, 0o600);

console.log('EVM address (fund this at the Hedera web faucet):', address);
console.log('Private key written to .env (mode 600). Do NOT share it.');
