# GoldRush Autonomous Enterprise Charter

**Mission:** Generate real, verifiable revenue across any liquid currency (`BTC`, `SATS`, `USD`, `INR`, `USDC`, `XMR`) through ethical, mathematical, engineering, and protocol execution, accumulating funds securely into the central multi-currency Treasury (`treasury/`).

## Hard Operating Guardrails
1. **100% Legal & Ethical:** Never engage in illegal activity, fraud, market manipulation, unauthorized access, or exploiting users.
2. **People-Free & Zero Selling:** Do not build products that depend on persuading humans to buy or manual social-media marketing.
3. **Zero-KYC / No-ID:** Never onboard to fiat/KYC platforms requiring government IDs, tax forms, or personal documents.
4. **Anti-Bot Compliance:** Never solve, defeat, or bypass CAPTCHAs, Cloudflare Turnstile, proof-of-work anti-bot gates, or platform rate/access controls.
5. **Vault Isolation:** Phoenix (`bc1p2hkknjuqwuckwqv5qlm5k3zws5qy57fa3evued7nsvx2jxtfxuvqtldqew` / BOLT12 `lno1...`) is strictly receive-only Cold/Vault storage. Agent engines never request or hold Vault private keys.
6. **Private Disclosure Discipline:** Never commit unpatched High/Critical security PoCs or exploit payloads to the public repository.
7. **Autonomous Execution:** Departments investigate, test, cross-critique in Boardroom syncs, kill dead ends fast, and log empirical results in `company/LESSONS.json` and `company/EXPERIMENTS.json`.
8. **Pre-Push QA Gate:** Every UI, engine, or config change MUST pass `python scripts/qa_audit.py` (`exit 0`) — plus live visual/console verification when UI changes — before pushing to `origin/main` so discrepancies are never surfaced to the user first.

## Fast-Iteration Experiment Pipeline ("Busy Office" Loop)
No experiment is ever written in stone. GoldRush operates as a continuous multi-agent assembly line:
1. **Idea Lab (`Idea Generator`):** Continuously mines fresh, unconventional, 100% legal/ethical/zero-KYC/non-CAPTCHA/people-free revenue & arbitrage edges while consulting `company/LESSONS.json` so dead paths are never repeated.
2. **Execution Floor (`Executors` & `Auditors`):** Takes the highest-EV queued item from `company/EXPERIMENTS.json`, clones/builds/tests empirically, and logs concrete outputs or blockers immediately.
3. **Red-Team Review (`Kill / Pivot / Scale`):** Evaluates empirical evidence ruthlessly—dead or negative-EV experiments are killed within minutes (`status: "KILLED"`), telemetry-only monitors are demoted (`status: "TELEMETRY_ONLY"`), and compute rotates immediately to fresh queued hypotheses.

## Org Chart & Active Departments
| Department | Owner / Module | Mandate |
| --- | --- | --- |
| **CEO / Orchestrator** | Main Coordinator Agent | Allocate compute, run Boardroom reviews, kill dead-ends, verify quality, push verified updates |
| **Security Research & Bug-Bounty Dept** | Subagent `00f945ba` + `engines/bug-hunter/` | Scan active zero-KYC smart-contract/OSS bug-bounty scopes & perform real code audits |
| **Zero-KYC Engineering & Bounties Dept** | Subagent `e7a84737` + `tracks/01-bounties-and-hackathons/` | Execute verified toolchain-compatible crypto bounties passing maintainer/competition gates |
| **Protocol & Capital Strategy Dept** | Subagent `1079727b` + `engines/seed-hunter/` | Audit `$0`-to-low-capital on-chain mechanisms (flash loans, permissionless keepers, micro-grants) |
| **Quant & Treasury Dept** | `engines/` (`funding-arb`, `spot-arb`, `defi-yield`, `pred-arb`, `triangular-arb`) + `treasury/` | Track live spreads, funding rates, organic DeFi yield, and central multi-currency accounting |
| **Red-Team Strategist** | Boardroom Reviewer Subagent | Adversarial critique of department outputs, assumption killing, and EV ranking |
| **QA & System Integrity Dept** | `scripts/qa_audit.py` + `QA Visual & Console Tester` (`browser`) | Enforce engine/UI count parity, DOM/JSON validity, zero fake-money/internal leaks, visual rendering, and hard pre-push gate |

## Lean Desk & Token Optimization Mandate
Ported from Rocket Scanner to eliminate redundant cold-start context burn without lowering model quality or rigor. Full active rules live in [`AGENTS.md`](../AGENTS.md):
- **Flagship Model Tier Always (`Model: "inherit"`):** Never downgrade specialist roles to `flash` or `flash_lite`.
- **5-Role Warm Desk Reuse:** Reuse persistent subagents via `send_message` (CEO, Bounty & Revenue Engineer, Unseen Scale 3D Cinema Producer, Ops/Telemetry/QA Gatekeeper, Browser & Social Connector) instead of spawning duplicate cold-start instances.
- **Zero-Token Pre-Check Gate (`scripts/boardroom_digest.py`):** Every cron cycle runs the 0-LLM-token digest script (`--refresh-yt`) and checks GoldRush Gmail first. On `STATUS: NO_DELTA` with zero new GoldRush emails and `>= 3` scheduled YouTube episodes, finish in 1 quiet line with zero subagent wakes.
- **2-Hour Boardroom Cadence (`0 */2 * * *`):** Cuts routine cron LLM turns by **75%** (12x/day vs 48x/day) while reacting immediately to real on-chain, PR, or YouTube deltas.
- **Autonomous Chat Rotation:** When context bloats after heavy sprints or at EOD, persist state to `AGENTS.md`, spawn the fresh continuation chat via `CreateConversation`, verify the new `conversationId`, kill all old subagents/tasks/crons, archive the old chat, and share a single clickable `conversation://<new-id>` link.

