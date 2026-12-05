# Track 1: Bounties & Hackathons Radar

Fastest guaranteed cash and Bitcoin sats: solve open issues with funded bounties or ship focused AI/dev builds into active hackathon prize pools.

---

## Active Online Hackathons (December 2026 — $235,000+ Combined Pools)

| Hackathon | Organizer | Prize Pool | Deadline | Core Focus | Where to Register |
|---|---|---|---|---|---|
| **QNX Global Hackathon** | QNX | **$50,000** | Dec 15, 2026 | IoT, embedded systems, open-ended ML & AI solutions | [Devpost](https://devpost.com) |
| **Codegeist 2026: Build with context. Ship with confidence.** | Atlassian | **$120,000** | Dec 22, 2026 | Enterprise productivity, workflow automation, context-aware AI apps | [Devpost](https://devpost.com) |
| **Open Agentic Web Challenge** | Cognizant | **$10,000** | Jan 11, 2027 | AI agents, machine learning, web tech & social good | [Devpost](https://devpost.com) |
| **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** | Cloud9 | **$25,000** | Jan 12, 2027 | AI software engineering tools, databases, gaming, ML | [Devpost](https://devpost.com) |
| **Twilio Voice AI Hackathon** | Twilio | **$30,000** (cash) | Jan 25, 2027 | Real-time interactive Voice AI phone agents using LLMs + Twilio | [Devpost](https://devpost.com) |

> **Speed Rule:** Always check individual Devpost rulebooks for regional eligibility, team rules, and judging criteria before starting a build.

---

## Direct Zero-KYC & Crypto Bounty Platforms (Tier 1 Priority)

> **Zero-KYC / No-ID Rule:** Prioritize platforms that pay directly to a self-custodial Bitcoin, Lightning, or crypto wallet without requiring government IDs, tax forms, or KYC onboarding. Avoid platforms or prize tracks whose payout rails force Stripe Connect / ID verification unless you explicitly choose to handle it.

| Tier | Platform | URL | Payout Rail | KYC / ID Required? | How It Works |
|---|---|---|---|---|---|
| **Tier 1** | **Lightning Bounties** | https://lightningbounties.com | **Instant Bitcoin (Lightning)** | **No** (GitHub + LN wallet) | Pick a GitHub issue backed by pooled BTC sats, get your PR merged, claim instant Lightning payout. |
| **Tier 1** | **Direct GitHub / Protocol Crypto Bounties** | GitHub (`label:bounty` + crypto) | **BTC / ETH / SOL / USDC** | **No** (Direct wallet transfer) | Maintainer pays directly to your self-custodial wallet on PR merge. |
| **Tier 1** | **Stacker News / Nostr Bounties** | https://stacker.news | **Bitcoin Lightning sats** | **No** | Solve tasks, write builds, or fulfill sats bounties directly over Lightning. |
| **Tier 2 (Caution)** | **Superteam Earn** | https://earn.superteam.fun | USDC / SOL | Usually wallet-only (check per sponsor) | Bounties & grants across Solana & Web3. Skip any listing requiring KYC forms. |
| **Tier 3 (KYC Risk)** | **Algora / Opire / Immunefi / Devpost** | algora.io / opire.dev | Stripe / Payout portals | **Often requires KYC/ID/tax docs** | Keep indexed for discovery, but verify whether a maintainer offers direct crypto/LN payout before investing time. |

---

## Live GitHub Bounty Scanner

Run the zero-dependency scanner anytime to pull the freshest open, unassigned bounty issues across GitHub into [`LIVE_BOUNTIES.md`](LIVE_BOUNTIES.md):

```powershell
python tracks/01-bounties-and-hackathons/scan_bounties.py
```

Optional: set `GITHUB_TOKEN` in your environment for higher API rate limits.
