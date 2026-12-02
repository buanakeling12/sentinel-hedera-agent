# RESEARCH.md — Sentinel (ETHGlobal Agentic Markets, Smartest DeFi Agent)

All facts below were verified live on 2026-12-02 (UTC) unless marked otherwise.
Do not trust a fact here that has no source line.

## Event / prize (verified via ETHGlobal prizes page, read by parent 2026-12-02)
- Event: ETHGlobal Agentic Markets, fully online/async. Total $50,000.
- Dates: 3–10 Dec 2026. Submissions due **10 Dec 2026 23:59 UTC**. Judging 11–14 Dec, winners 15 Dec.
- Track: **Smartest DeFi Agent — Hedera, $7,000** (1st $4,000 / 2nd $2,000 / 3rd $1,000).
- Qualification: an AI agent that decides AND executes at least one DeFi action on
  Hedera testnet or mainnet (trade, order, deposit, repayment, vote). Public GitHub
  repo with README (setup, architecture, how the agent decides). Demo video max 5 min
  showing the agent deciding and acting.
- Nice-to-have (from prize page): reacts to live data (price oracle, news, on-chain
  event); guardrails (spend limits / human approval for big moves); decision audit
  trail on HCS; multi-agent coordination; pays for data via x402; on-chain agent
  identity via ERC-8004 or HCS-14.
- Owner is registered (buanakeling12@gmail.com). Fresh build — NOT the Built-on-Hedera
  continuity prize (no prior Hedera project exists).

## Hedera testnet — verified live 2026-12-02
- Chain ID 296. RPC: https://testnet.hashio.io/api — `eth_chainId` returns 200.
- Mirror node: https://testnet.mirrornode.hedera.com — `GET /api/v1/accounts` returns 200.
- Explorer: https://hashscan.io/testnet/
- Faucet: web faucet at portal.hedera.com — paste an EVM address, click
  "RECEIVE 100 TESTNET HBAR". Auto-creates a **hollow account** (alias = EVM address,
  no key on record) funded with 100 HBAR. The account is completed by using it as
  fee payer in a tx signed with the matching ECDSA key.
  - Portal account alternative: 1000 HBAR initial, up to 1000 HBAR/day.
  - Faucet API (`POST /api/disbursement/cli`) needs a Hedera Portal Personal Access
    Token — not available to this build; web faucet via browser is the path.
  - Source: https://docs.hedera.com/evm/quickstart/get-test-hbar (updated 2026-11-24)
    and https://docs.hedera.com/native/tutorials/getting-started/create-fund-account
- CoinGecko (verified live 2026-12-02): HBAR $0.051053 (-3.74% 24h),
  SAUCE $0.00770237 (-2.20% 24h). Endpoint used:
  `GET /api/v3/simple/price?ids=hedera-hashgraph,saucerswap&vs_currencies=usd&include_24hr_change=true`

## Hedera Agent Kit JS (evaluated, not adopted as a dependency)
- Repo: https://github.com/hashgraph/hedera-agent-kit-js — public, Apache-2.0,
  v4 monorepo (commit 81bd43a8, 442 commits). Core `@hashgraph/hedera-agent-kit`,
  SDK `@hiero-ledger/sdk`, LangChain adapter available.
- Provides core account/consensus(HCS)/token/query plugins, Hooks & Policies
  (incl. an HCS audit-trail hook example and a max-recipients policy),
  `AgentMode.AUTONOMOUS` / `RETURN_BYTES`.
- Decision: Sentinel uses `@hiero-ledger/sdk` directly. Reasons: the agent's
  decision logic, guardrails and audit trail are fully transparent in our own
  code (judges can read them), fewer moving parts, no LLM-framework weight.
  The kit's hook/policy pattern is re-implemented in plain code
  (`src/guardrails.ts`, `src/audit.ts`).

## SaucerSwap testnet — contract IDs (official docs, verified via docs.saucerswap.finance)
- Source: https://docs.saucerswap.finance/developers/contracts (updated 2026-09-07)
- WHBAR contract 0.0.15057; WHBAR token 0.0.15058
  (`0x0000000000000000000000000000000000003aD2`)
- V1 Factory 0.0.9959; **V1 Router V3 0.0.19264**
  (`0x0000000000000000000000000000000000004b40`) — current V1 router for swaps.
- V2 Factory 0.0.1197038; V2 SwapRouter 0.0.1414040; V2 QuoterV2 0.0.1390002.
- SAUCE token 0.0.1183558 (`0x0000000000000000000000000000000000120f46`)
- xSAUCE token 0.0.1418651.
- V1 swap function: `swapExactETHForTokens(uint256,address[],address,uint256)`
  on the router, path `[WHBAR token, SAUCE]`, value in HBAR. Quote via
  `getAmountsOut`. Confirmed by an independent prior testnet run (YieldLinks
  docs): 20 HBAR -> SAUCE via router 0.0.19264 works on testnet.
- Token association: every HTS token must be associated with the account before
  it can receive it (SDK `TokenAssociateTransaction`, or HTS precompile 0x167).
- There is also a third-party `hak-saucerswap-plugin`
  (github.com/hedera-dev/hak-saucerswap-plugin) with the same testnet constants
  baked in (`SAUCERSWAP_TESTNET`: router 0.0.19264, v2 router 0.0.1414040,
  WHBAR token 0.0.15058). Not used; constants cross-checked against it.

## Price oracles / live data
- Primary: CoinGecko public API (no key) for HBAR + SAUCE USD + 24h change.
- On-chain cross-check: V1 WHBAR/SAUCE pair reserves via the factory
  (`getPair`) + `getReserves`, read through the testnet RPC. Gives an on-chain
  price independent of CoinGecko.
- Pyth on Hedera testnet exists (referenced by the event's own
  agentmarket-hedera-defi skill) but is not needed for v1; listed as future work.
- News: no news API wired in v1 (decision is price-driven; see DECISION.md in
  README). Adding a news feed is future work, not a v1 requirement.

## Agent identity (nice-to-have, deferred)
- HCS-14 / ERC-8004 on-chain agent identity: listed as a prize nice-to-have.
  Cheap version implemented in v1: the agent publishes a signed identity
  record (name, purpose, operator account, policy hash) as the first message
  of its HCS audit topic. A full ERC-8004 registry entry is future work.

## Open items / risks
1. ~~Testnet funding: needs a browser run of the web faucet (parent) OR a Portal
   signup. No programmatic faucet access without a Portal PAT.~~ DONE
   2026-12-02: Portal account created (buanakeling12@gmail.com, 0.0.11624475),
   100 testnet HBAR claimed to agent 0.0.11695962. Faucet limit resets daily
   (0 left today); a second 100 HBAR is claimable 2026-12-03 if needed.
   NOTE: cloud browser fails Cloudflare Turnstile on portal.hedera.com
   (5 checkbox resets); device browser passed it first try. First live
   trade 2026-12-02 10:49 WIB: BUY 10 HBAR → 568.69 SAUCE, tx
   0xa41815135b6c7a71829d1068e98a1f96a797eaee902961557df75966c5e5b46e.
   HCS topic 0.0.11695990 (identity record published).
2. CoinGecko free tier is rate-limited; the agent caches prices and falls back
   to on-chain pair reserves if CoinGecko fails.
3. SaucerSwap V1 testnet liquidity for WHBAR/SAUCE is thin — keep trade sizes
   small (<= 20 HBAR) and set a slippage cap (2%).

## Testnet price finding (verified 2026-12-02 — changes the design)
- V1 WHBAR/SAUCE pair exists: `0xfE7CC3cEb7b1128bfC3889184E2d5561BF74bfb3`
  (factory `allPairsLength` = 863). Reserves: 75,334.6 HBAR vs 4,297,657.7 SAUCE
  => **57.05 SAUCE per HBAR on-chain**.
- CoinGecko implies ~0.15 SAUCE per HBAR (SAUCE $0.00769 / HBAR $0.051).
  Divergence ~37,749%. The testnet pool price does NOT track the real market:
  testnet SAUCE is play money with its own local price.
- Consequence: the on-chain pool is a liquidity/existence check only, NEVER a
  price oracle or a trade gate. Direction comes from CoinGecko (real market
  momentum); execution price comes from the router `getAmountsOut` quote with
  a 2% slippage cap. The agent's P&L is measured in testnet HBAR/SAUCE.
- Also fixed: an event skill repo listed the V1 factory as `0x...4B3F` — that
  address has NO code on testnet. The correct factory is 0.0.9959
  (`0x...26E7`, 16,811 code bytes). Router 0.0.19264 verified live (20,117
  code bytes).
- **Units trap (caught 2026-12-02, in two stages):** Hedera has TWO unit
  systems — token amounts and tx value — and they must not be mixed.
  (a) TOKEN amounts in router calls use the token's decimals: 1 HBAR =
  1e8 WHBAR units, so `parseUnits(x, 8)` for HBAR and `parseUnits(x, 6)`
  for SAUCE. A quote made with parseEther returned ~4.3M SAUCE (the whole
  pool) — proof token amounts must use 8 decimals.
  (b) TX `value` is wei, and on Hedera 1 HBAR = 1e18 wei (1 tinybar =
  1e10 wei). The first live broadcast used the token-unit number as value
  (1e9 wei = 0.1 tinybar) and the relay rejected it ("Value can't be
  non-zero and less than 10_000_000_000 wei which is 1 tinybar"). Fixed to
  `parseEther` for value in `src/swap.ts`; second attempt broadcast
  cleanly (see `test/units.test.ts`).
  Live quote after the fix: **10 HBAR -> 568.69 SAUCE** (56.87 SAUCE/HBAR,
  matches pool reserves). A quote made with parseEther returned ~4.3M SAUCE
  (the whole pool) — proof the old code was wrong.
