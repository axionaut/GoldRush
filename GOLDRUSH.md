# GoldRush — 1.00000000 BTC Brute-Force Portfolio

**Objective:** Earn **1.00000000 BTC** (`100,000,000 sats`) online using parallel, ethical, asymmetric, high-leverage bets — with **one Central Treasury** accumulating directly into your self-custodial wallet.

---

## Operating Rules

0. **Zero-KYC / No-ID Only:** Do **not** use platforms or payment processors that demand government IDs, KYC verification, tax/business documents, or personal/private info. All revenue routes directly to your self-custodial **Bitcoin (on-chain + Lightning)** or permissionless crypto wallets.
1. **Parallel Asymmetric Bets:** Run direct bounties, viral internet stunts, paid micro-tools, programmatic directories, and continuous idea scouting simultaneously.
2. **Ship in <48 Hours:** Launch working MVPs before over-engineering.
3. **Zero / Minimal Upfront Spend:** Default to `$0` infrastructure (Cloudflare Workers/Pages, GitHub Pages, GitHub Actions, pure static/vanilla stacks).
4. **7-Day Signal Gate:** Measure clicks, PR merges, and conversions within 7 days. Ruthlessly kill duds and double down on traction.
5. **Central Accumulation & Instant Handover:** Manage all payout addresses in [`treasury/vault.config.json`](treasury/vault.config.json), sync across all tracks with `python treasury/sync_rails.py`, and generate your audit + self-custody sweep report anytime with `python treasury/treasury.py handover`.

---

## Command Center & Portfolio Map

| System / Track | Entry Point | Purpose | Status |
|---|---|---|---|
| **Command Center** | [`index.html`](index.html) | Unified dark-gold dashboard tracking `1.00000000 BTC` progress & all tracks | **Live** |
| **Central Treasury** | [`treasury/HANDOVER.md`](treasury/HANDOVER.md) · [`treasury/treasury.py`](treasury/treasury.py) | Single vault config (`vault.config.json`), rail sync (`sync_rails.py`), live BTC/USD ledger (`ledger.json`) & handover checklist | **Active** |
| **Continuous Idea & Inspiration Scout** | [`scout/INSPIRATIONS_AND_IDEAS.md`](scout/INSPIRATIONS_AND_IDEAS.md) · [`scout/LIVE_SIGNALS.md`](scout/LIVE_SIGNALS.md) | Automated 4-hour local daemon + 6-hour GitHub Action scouring HN/GitHub & real-world indie hits | **Active (4h Daemon)** |
| **Track 1: Bounties & Hackathons** | [`tracks/01-bounties-and-hackathons/ZERO_KYC_TARGETS.md`](tracks/01-bounties-and-hackathons/ZERO_KYC_TARGETS.md) · [`LIVE_BOUNTIES.md`](tracks/01-bounties-and-hackathons/LIVE_BOUNTIES.md) | Zero-KYC Lightning/crypto bounty targets + verified GitHub bounty scanner | **Active** |
| **Track 2: SlopIndex (Viral AI Forensic Tool)** | [`tracks/02-slop-index/index.html`](tracks/02-slop-index/index.html) · [`analyzer.js`](tracks/02-slop-index/analyzer.js) | Instant 0–100% AI Slop Detector + 1200×630 Slop Receipt PNG + De-Slop Rewriter (10k sats Pro) | **Live on Pages** |
| **Track 3A: RepoLaunchKit** | [`tracks/03-micro-tools/repo-launch-kit/index.html`](tracks/03-micro-tools/repo-launch-kit/index.html) | GitHub Repo -> README, 1200×630 OG PNG Card, X/HN/PH/Reddit Launch Kit (25k sats unlock) | **Live on Pages** |
| **Track 3B: ScopeShield** | [`tracks/03-micro-tools/scope-shield/index.html`](tracks/03-micro-tools/scope-shield/index.html) | Freelance Scope-Creep Shield, print-ready SOW, Deposit Invoice & Pushback Emails (20k sats Pro) | **Live on Pages** |
| **Track 4: Bounty Radar Site** | [`tracks/04-programmatic-assets/bounty-radar-site/index.html`](tracks/04-programmatic-assets/bounty-radar-site/index.html) | Auto-updating SEO directory (6h GitHub Action) monetized via 250k sats/wk sponsor slot | **Live on Pages** |
| **Track 5: 402Gate (L402 Paywall)** | [`tracks/05-402gate/index.html`](tracks/05-402gate/index.html) · [`worker.js`](tracks/05-402gate/worker.js) | Drop-in HTTP 402 Lightning paywall reverse proxy + interactive 402 simulator (50k sats Pro Kit) | **Live on Pages** |
| **Track 6: TelemetryAudit** | [`tracks/06-telemetry-audit/index.html`](tracks/06-telemetry-audit/index.html) · [`scanner.js`](tracks/06-telemetry-audit/scanner.js) | Instant GitHub/manifest telemetry scanner + Privacy Receipt PNG + Strip Script (15k sats Pro) | **Live on Pages** |
| **AI/SEO Discovery & Nostr Publisher** | [`llms.txt`](llms.txt) · [`sitemap.xml`](sitemap.xml) · [`scripts/nostr-publisher/publish.mjs`](scripts/nostr-publisher/publish.mjs) | AI search indexing + autonomous permissionless Nostr network distribution | **Active** |
