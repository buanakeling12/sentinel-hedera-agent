# Sentinel — a smart-DCA DeFi agent on Hedera testnet

**ETHGlobal Agentic Markets · Smartest DeFi Agent (Hedera, $7,000)**

Sentinel watches live HBAR/SAUCE prices, decides with a transparent published
rule set, executes guarded swaps on SaucerSwap testnet, and publishes every
decision to an HCS audit topic. It is judged on being *smart and useful* — so
its intelligence is legible: you can read the rules, replay the audit trail,
and verify every trade on HashScan.

> **Status (2026-12-02):** built and tested. Decision engine 11/11 tests pass.
> Live price feeds verified; live router quote verified (10 HBAR → 568.69 SAUCE).
> **Funded + live:** 100 testnet HBAR from the faucet; first trade executed
> 2026-12-02 10:49 WIB — BUY 10 HBAR → 568.69 SAUCE
> ([tx](https://hashscan.io/testnet/transaction/0xa41815135b6c7a71829d1068e98a1f96a797eaee902961557df75966c5e5b46e)).
> Audit trail on HCS topic `0.0.11695990` (identity record published).

## What it does

| Step | How |
| --- | --- |
| Sense | CoinGecko (HBAR + SAUCE USD, 24h change) + SaucerSwap V1 pool reserves via testnet RPC |
| Decide | Deterministic rule set in `src/decision.ts` (see below) — every firing rule is named in the decision record |
| Guard | `src/guardrails.ts`: max 20 HBAR/trade, max 50 HBAR/day, 10-min cooldown, 2% slippage cap, optional human approval |
| Act | SaucerSwap V1 router `0.0.19264`: `swapExactETHForTokens` HBAR → SAUCE (dip-DCA) or SAUCE → HBAR (take-profit) |
| Audit | Every decision + execution is published to an HCS topic and mirrored to `evidence/decisions.jsonl` |

## The decision rules (all thresholds in `src/config.ts`)

- **BUY SAUCE (dip-DCA):** SAUCE 24h ≤ −2% **and** HBAR 24h > −5% (no broad crash) **and** cooldown elapsed **and** daily budget remains. Size: 10 HBAR (clamped by guardrails).
- **SELL SAUCE (take-profit):** SAUCE 24h ≥ +8% **and** SAUCE balance ≥ 500. Size: 25% of holdings.
- **HOLD otherwise**, with the reason recorded (no signal / crash guard / cooldown / budget exhausted / feed incomplete).

## Honest design notes

- **No fake AI.** The trade decision is a deterministic rule set, not an LLM
  output. An LLM never picks a trade here. (An optional LLM commentary hook
  is future work; it would only narrate a decision, never change one.)
- **Testnet prices are local.** The SaucerSwap testnet pool holds ~75k HBAR vs
  ~4.3M SAUCE (~57 SAUCE/HBAR) while CoinGecko implies ~0.15 SAUCE/HBAR.
  Testnet SAUCE is play money. So CoinGecko drives *direction* (real-market
  momentum) and the on-chain quote drives *execution*; the pool is a
  liquidity check, never a price oracle. P&L is measured in testnet HBAR/SAUCE.
- **Units trap (caught by a failed broadcast, then fixed):** Hedera has TWO
  unit systems and they must not be mixed. Token amounts in router calls use
  the token's decimals (WHBAR 8, SAUCE 6), so 10 HBAR = 10 * 1e8 WHBAR units
  (`parseUnits(x, 8)`). But the EVM tx `value` field is wei, and on Hedera
  1 HBAR = 1e18 wei (`parseEther`), because 1 tinybar = 1e10 wei. The first
  live attempt sent `parseUnits("10", 8)` (= 1e9 wei = 0.1 tinybar) as value
  and the relay rejected it ("Value can't be non-zero and less than
  10_000_000_000 wei which is 1 tinybar"). Fixed in `src/swap.ts`; the
  second attempt broadcast cleanly. Regression-tested in
  `test/units.test.ts`.

## Setup

```bash
npm install
cp .env.example .env
node scripts/generate-key.mjs   # fresh ECDSA keypair -> .env (mode 600)
# Fund the printed EVM address at the Hedera web faucet (portal.hedera.com)
#   -> 100 testnet HBAR, auto-creates the account
node scripts/resolve-account.mjs # writes OPERATOR_ID into .env
npm run balance                  # verify funding
npm run audit -- --init          # create the HCS audit topic -> HCS_TOPIC_ID
npm run decide                   # what the agent would do right now (no execution)
MODE=live npm run run            # one live cycle (default MODE=dry only logs)
npm run run:loop                 # cycle every 10 minutes
npm test                         # decision + units tests
```

`.env` is git-ignored and mode 600. **Testnet only — never put a mainnet key here.**

## Architecture

```
src/
  config.ts      env + contract ids + guardrail defaults (testnet only)
  price.ts       CoinGecko + on-chain pool reserves
  decision.ts    transparent rule set (the "brain", fully auditable)
  guardrails.ts  hard limits + human-approval flag
  hedera.ts      @hiero-ledger/sdk: balances, token associate, HCS topic
  swap.ts        ethers: SaucerSwap V1 router quotes + swaps
  audit.ts       HCS audit records + local evidence log
  state.ts       daily budget + last-trade persistence
  agent.ts       one sense-decide-guard-act-audit cycle
  cli.ts         price | decide | balance | run | audit
scripts/
  generate-key.mjs    fresh ECDSA keypair -> .env (mode 600)
  resolve-account.mjs mirror-node lookup -> OPERATOR_ID
  check-quote.ts      live router quote sanity check
test/
  decision.test.ts    9 branch tests for the rule set
  units.test.ts       HBAR/SAUCE decimals regression tests
```

## Evidence

- Agent account: `0.0.11695962` — EVM `0x7adbf4D5308B3E6000816E9D1Ac4aD0aE5F246a2` ([HashScan](https://hashscan.io/testnet/account/0.0.11695962))
- HCS audit topic: `0.0.11695990` ([HashScan](https://hashscan.io/testnet/topic/0.0.11695990)) — DECISION + EXECUTION records, identity record published
- Trades: `evidence/transactions.md` (tx hashes + HashScan links, filled as they land)
  - 2026-12-02 10:49 WIB — BUY 10 HBAR → 568.69 SAUCE — [0xa41815135b6c7a71829d1068e98a1f96a797eaee902961557df75966c5e5b46e](https://hashscan.io/testnet/transaction/0xa41815135b6c7a71829d1068e98a1f96a797eaee902961557df75966c5e5b46e)

## Demo video

See [DEMO-SCRIPT.md](DEMO-SCRIPT.md) — 5-minute outline showing the agent
deciding live and executing on testnet.

## Future work (not in v1)

- News-sentiment input (e.g. a crypto-news API) as a third signal.
- Pyth on-chain price feed as an additional oracle.
- Optional LLM commentary on decisions (narration only, never decisive).
- ERC-8004 / HCS-14 on-chain agent identity (v1 publishes an identity record
  as the first HCS message instead).
- Bonzo Finance lending as a second DeFi action (deposit/borrow).

## Links

- Event: https://ethglobal.com/events/agenticmarkets/prizes#hedera
- Hedera Agent Kit: https://github.com/hashgraph/hedera-agent-kit-js
- SaucerSwap contracts: https://docs.saucerswap.finance/developers/contracts
- Faucet/docs: https://docs.hedera.com/evm/quickstart/get-test-hbar
- Research notes: [RESEARCH.md](RESEARCH.md)
