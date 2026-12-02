# Demo video script — Sentinel (max 5 minutes)

Goal: show the agent **deciding and acting** on Hedera testnet, with the
reasoning visible. Record the terminal + HashScan in a browser side by side.
No voiceover tricks — the audit trail is the narration.

## 0:00–0:30 — The problem (talking head / title card)
- "DeFi agents that trade blindly blow up. Sentinel is a DeFi agent that
  shows its work: every decision is a published rule, every trade is on
  HashScan, every reason is in an HCS audit log."
- Show the ETHGlobal prize line: Smartest DeFi Agent, Hedera.

## 0:30–1:15 — How it decides (screen: README + src/decision.ts)
- Walk the three rules in 30 seconds: dip-DCA buy (SAUCE −2% 24h, no crash),
  take-profit sell (SAUCE +8% 24h), hold otherwise.
- Point at the guardrails: 20 HBAR/trade, 50 HBAR/day, 10-min cooldown,
  2% slippage cap.
- Say the honest line: "No LLM picks the trade. The rules are deterministic
  and public — the agent's job is to sense, apply them, act, and explain."

## 1:15–2:30 — Live sense + decide (terminal)
- Run `npm run price` — show live HBAR/SAUCE prices from CoinGecko and the
  on-chain pool reserves.
- Run `npm run decide` — show the live decision with its reasons.
  (If the market says HOLD, say so on camera and explain why — a HOLD with
  reasons is also the agent working. Then, if needed, run a second cycle
  after a dip, or show a recorded BUY cycle.)

## 2:30–4:00 — Live execution (terminal + HashScan)
- Run `MODE=live npm run run` — show the quote (10 HBAR → ~569 SAUCE),
  the swap broadcast, and the tx hash.
- Open the tx on HashScan (testnet): show the swap succeeded and the SAUCE
  balance changed (`npm run balance` before/after).
- Open the HCS audit topic on HashScan: show the DECISION and EXECUTION
  messages with the same reasons and tx hash. This is the audit trail.

## 4:00–4:45 — What makes it smart (talking head / screen)
- Two catches found during the build (show RESEARCH.md):
  1. Testnet pool prices don't track the real market (~57 vs ~0.15 SAUCE/HBAR)
     — so the pool is a liquidity check, never a price oracle.
  2. Hedera has two unit systems: token amounts are 8-decimal (10 HBAR =
     10 * 1e8 WHBAR units) but the EVM tx `value` is wei (1 HBAR = 1e18 wei).
     The first live swap sent the token-unit number as value (0.1 tinybar)
     and the relay rejected it — fixed to `parseEther`, second attempt
     broadcast cleanly.
- Guardrails + audit trail = an agent you can trust with real money later.

## 4:45–5:00 — Close
- Repo link on screen, "Testnet only. Built for ETHGlobal Agentic Markets."
- "Sentinel doesn't hide its reasoning. It publishes it."

## Checklist before recording
- [x] Faucet funded (100 testnet HBAR) + OPERATOR_ID resolved (0.0.11695962)
- [x] HCS topic created (0.0.11695990) + identity record published
- [x] At least one live BUY executed with a HashScan link (10 HBAR → 568.69 SAUCE)
- [ ] `npm test` green on camera (optional, 5 seconds)
- [ ] Terminal font large enough to read at 720p
