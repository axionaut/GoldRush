# GoldRush — Zero-Placeholder Distribution Queue

All copy below is **100% ready to paste** with live `https://axionaut.github.io/GoldRush/...` URLs. No placeholders, no edits required before posting.

---

## Live URL Index

- **Command Center:** https://axionaut.github.io/GoldRush/
- **The 1 BTC Grid:** https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/
- **RepoLaunchKit:** https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/
- **ScopeShield:** https://axionaut.github.io/GoldRush/tracks/03-micro-tools/scope-shield/
- **Bounty Radar:** https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/
- **402Gate:** https://axionaut.github.io/GoldRush/tracks/05-402gate/

---

## 1. Hacker News (`Show HN`)

### 1A. Show HN — The 1 BTC Grid
- **URL:** `https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/`
- **Title:** `Show HN: The 1 BTC Grid – 10,000 permanent tiles at 10,000 sats each`
- **First Comment (Ready to Paste):**
```text
Hey HN,

In 2005 Alex Tew sold 1,000,000 pixels for $1 each on The Million Dollar Homepage. I built a minimalist satoshi-denominated reboot: The 1 BTC Grid.

Live demo: https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/

The math is simple:
- 100 x 100 grid = 10,000 permanent tiles
- 10,000 sats per tile (0.0001 BTC)
- 10,000 x 10,000 sats = 100,000,000 sats = 1.00000000 BTC

Technical details:
- Frontend is pure HTML5 Canvas with devicePixelRatio scaling, drag-to-select rectangular bounding boxes, live collision detection against claimed blocks, and hover tooltips.
- Works standalone over static JSON on GitHub Pages, or backed by a Cloudflare Worker + KV store (`GET /api/tiles`, `POST /api/claim`, webhook verification) for atomic claim persistence.
- Settlement is Zero-KYC / self-custodial Bitcoin on-chain (Taproot) and Lightning.

Curious what builders think of the Canvas UX and whether a sat-denominated pixel wall still resonates in 2026.
```

---

### 1B. Show HN — RepoLaunchKit
- **URL:** `https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/`
- **Title:** `Show HN: RepoLaunchKit – Paste a GitHub URL, get a README, 1200x630 OG card, and launch kit`
- **First Comment (Ready to Paste):**
```text
Hey HN,

Good open-source repos constantly launch with a two-sentence README, no Open Graph preview image, and an improvised Show HN / X post written at midnight.

I built RepoLaunchKit to fix that in 60 seconds, 100% client-side:
https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/

Paste any public `owner/repo` or GitHub URL (with instant manual fallback if GitHub API rate-limits you), and it generates:
1. A structured `README.md` with shields.io badges, install steps, and feature blocks.
2. A live 1200x630 Open Graph social card rendered on HTML5 Canvas with 1-click PNG export.
3. Ready-to-edit X launch thread, Show HN pitch, Product Hunt copy, and Reddit draft.

Zero backend, zero tracking, zero login. The core README, OG card, and X opener are free; the full `.md` bundle unlock is 25,000 sats via Bitcoin/Lightning.

Would love feedback on which README sections or OG card layouts actually make you click or star a new repo.
```

---

### 1C. Show HN — 402Gate
- **URL:** `https://axionaut.github.io/GoldRush/tracks/05-402gate/`
- **Title:** `Show HN: 402Gate – Drop-in HTTP 402 Lightning paywall proxy for APIs and MCP servers`
- **First Comment (Ready to Paste):**
```text
Hey HN,

AI agents and MCP tools hit a wall the moment they need paid APIs: credit cards, OAuth flows, and KYC dashboards don't work for autonomous scripts. HTTP 402 ("Payment Required") has been reserved since 1997 for this exact problem, and L402/x402 makes it practical over Lightning.

I built 402Gate, an interactive HTTP 402 paywall gateway and protocol workbench:
https://axionaut.github.io/GoldRush/tracks/05-402gate/

How it works:
- Put 402Gate in front of any HTTP endpoint or MCP server route.
- Unauthenticated requests receive `HTTP 402 Payment Required` with a `WWW-Authenticate: L402` challenge and a satoshi invoice.
- Once the client or agent pays the Lightning invoice and retries with the preimage/macaroon token, the request proxies straight through to the upstream API.
- Zero accounts, zero API-key signup forms, zero KYC—just direct self-custodial satoshi settlement per call.

You can test the 402 challenge/response lifecycle, inspect headers, and configure route pricing directly at https://axionaut.github.io/GoldRush/tracks/05-402gate/.

Curious how other devs here are handling metering and agent-to-API payments without forcing users through Stripe onboarding.
```

---

## 2. Stacker News & Nostr

### 2A. Stacker News — The 1 BTC Grid
- **Board:** `~bitcoin` or `~tech`
- **Title:** `10,000 tiles × 10,000 sats = 1 BTC — Can an internet wall sell out in sats?`
- **Body (Ready to Paste):**
```markdown
Remember The Million Dollar Homepage from 2005? I built a Bitcoin-native version priced entirely in satoshis: **The 1 BTC Grid**.

Live wall: https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/

- **Grid:** 100 × 100 = 10,000 permanent tiles
- **Price:** 10,000 sats per tile (0.0001 BTC)
- **Total Cap:** 10,000 × 10,000 sats = **1.00000000 BTC**
- **Rails:** Zero-KYC self-custodial Bitcoin on-chain (Taproot) & Lightning

Drag across any open coordinates on the Canvas, preview your brand/project/meme live on the grid, and lock in your block. Looking for the first wave of Bitcoin builders, Nostr apps, and FOSS projects to claim genesis tiles on the wall.
```

---

### 2B. Stacker News — 402Gate
- **Board:** `~bitcoin` / `~devs`
- **Title:** `402Gate: Drop-in HTTP 402 (L402) Lightning paywall for any API or MCP server`
- **Body (Ready to Paste):**
```markdown
If you're shipping an API, scraper, or MCP server and want to charge sats per request without creating user accounts, API key portals, or KYC payment flows, check out **402Gate**:

https://axionaut.github.io/GoldRush/tracks/05-402gate/

Any unauthenticated call returns `402 Payment Required` with an `L402` invoice challenge. An agent or CLI client pays the sats, attaches the authorization proof, and gets the payload immediately—routing straight to self-custodial Bitcoin/Lightning.

Try the interactive 402 flow and endpoint config at https://axionaut.github.io/GoldRush/tracks/05-402gate/. Feedback from Lightning / L402 builders welcome!
```

---

### 2C. Stacker News — Bounty Radar
- **Board:** `~jobs` / `~bitcoin`
- **Title:** `Bounty Radar: Live open-source, Lightning & crypto bounties + $235k+ hackathons (refreshed every 6h)`
- **Body (Ready to Paste):**
```markdown
Built a fast, zero-noise radar that aggregates open unassigned GitHub bounty issues, Lightning/Algora rewards, and $235,000+ in active developer hackathons in one static directory:

https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/

- Refreshes automatically every 6 hours via GitHub Actions
- Filter by Lightning/crypto payouts, GitHub issues, Algora, or hackathons
- Includes a live machine-readable JSON feed: https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/data/bounties.json
- Sponsors/protocols can pin a featured bounty or dev tool for 250,000 sats/wk (Zero-KYC).

If you're stacking sats by shipping PRs, bookmark it and let me know which repos or bounty feeds to index next.
```

---

### 2D. Nostr Notes (Ready to Paste)

**Nostr Note 1 — The 1 BTC Grid:**
```text
Built a Bitcoin-native Million Dollar Homepage: 10,000 tiles × 10,000 sats = 1.00000000 BTC.

Drag to select your coordinates, preview live on the HTML5 Canvas, and claim your permanent block via Zero-KYC Bitcoin or Lightning ⚡

https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/

#bitcoin #lightning #plebchain #buildinpublic
```

**Nostr Note 2 — 402Gate:**
```text
Stop forcing AI agents and CLI users through credit cards and login walls.

402Gate puts a drop-in HTTP 402 (L402) Lightning paywall in front of any API or MCP server. Request -> 402 invoice -> pay sats -> 200 OK. Zero KYC, self-custodial.

https://axionaut.github.io/GoldRush/tracks/05-402gate/

#L402 #lightning #bitcoin #nostr #aiagents
```

**Nostr Note 3 — Bounty Radar:**
```text
Want to stack sats shipping open-source PRs?

Bounty Radar aggregates live GitHub bounties, Lightning rewards, and $235k+ in active hackathons—auto-refreshed every 6 hours, zero tracking:

https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/

#bitcoin #lightning #opensource #bounties
```

---

## 3. Reddit

### 3A. `r/Bitcoin` — The 1 BTC Grid + Zero-KYC Stack
- **Title:** `I built a sat-denominated 100x100 internet wall (10,000 tiles × 10,000 sats = 1.00000000 BTC) + an L402 paywall gateway`
- **Body (Ready to Paste):**
```markdown
Working on a parallel portfolio of Zero-KYC, self-custodial Bitcoin & Lightning web tools called **GoldRush** (target: 1.00000000 BTC total across 5 live apps, tracked publicly at https://axionaut.github.io/GoldRush/).

Two of the Bitcoin-native pieces I just shipped:

1. **The 1 BTC Grid:** https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/
   - 100×100 interactive Canvas wall = 10,000 permanent tiles
   - Fixed price of 10,000 sats per tile (0.0001 BTC) -> 100,000,000 sats total
   - Live drag-select preview, collision detection, Taproot on-chain & Lightning settlement

2. **402Gate:** https://axionaut.github.io/GoldRush/tracks/05-402gate/
   - Drop-in HTTP `402 Payment Required` (L402) Lightning paywall proxy for monetizing APIs and MCP endpoints per request with zero accounts or KYC.

Also running a live auto-updating **Bounty Radar** for Lightning & FOSS bounties: https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/

Everything runs on $0 static + edge Worker infrastructure and settles directly to self-custody. Would love honest feedback from Bitcoiners on the UX and what kind of Bitcoin micro-tools you'd actually pay sats for.
```

---

### 3B. `r/SideProject` — GoldRush Portfolio + RepoLaunchKit & 1 BTC Grid
- **Title:** `I shipped 5 zero-backend micro-apps in parallel (no Stripe, no logins, pure static + Workers) to chase a 1.0 BTC goal`
- **Body (Ready to Paste):**
```markdown
Instead of spending 6 months building one big SaaS before talking to users, I built a parallel portfolio of 5 small, focused web apps—all hosted for $0 and monetized permissionlessly with Bitcoin/Lightning:

Dashboard tracking everything: https://axionaut.github.io/GoldRush/

Here is what's live:
1. **RepoLaunchKit** (https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/) — Paste any GitHub repo URL and get a structured `README.md`, a 1200×630 OG social card PNG (rendered on Canvas), and X/Show HN/Product Hunt/Reddit launch copy.
2. **ScopeShield** (https://axionaut.github.io/GoldRush/tracks/03-micro-tools/scope-shield/) — Generates an airtight freelance Statement of Work (with revision cap & kill-fee clauses), print-ready deposit invoice, and 3 scope-creep pushback emails.
3. **The 1 BTC Grid** (https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/) — 10,000-tile interactive pixel wall at 10,000 sats per tile (100×100 HTML5 Canvas).
4. **Bounty Radar** (https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/) — Auto-refreshed every 6 hours via GitHub Actions with open-source bounties and $235k+ in hackathons.
5. **402Gate** (https://axionaut.github.io/GoldRush/tracks/05-402gate/) — Drop-in HTTP 402 Lightning paywall proxy for APIs and MCP servers.

Happy to share how the GitHub Actions + static Canvas + Cloudflare Worker setup works, and curious which of the 5 looks most useful to you.
```

---

### 3C. `r/freelance` — ScopeShield
- **Title:** `I built a free browser tool that generates an airtight SOW (with revision cap & kill-fee), deposit invoice, and 3 scope-creep pushback emails in 2 minutes`
- **Body (Ready to Paste):**
```markdown
Every time I see freelancers get burned on here, it's the same three things: starting work without a deposit, vague "we'll iterate until you're happy" revision terms, and awkward emails when a client asks for extra features for free.

So I built **ScopeShield** — a zero-login, browser-only generator:
https://axionaut.github.io/GoldRush/tracks/03-micro-tools/scope-shield/

You plug in your deliverables, deposit percentage (e.g., 50/50), revision cap, hourly overage rate, and kill-fee percentage, and it live-renders:
1. A clean, print-to-PDF **Statement of Work** with Change-Order, Revision Cap, and Kill-Fee clauses.
2. A matching **Itemized Deposit Invoice** supporting Bank, Bitcoin, and Lightning payment rails.
3. **3 copy-ready Scope-Creep Pushback Emails** ("Polite Change-Order Quote", "Revision Cap Reached", "Deposit Reminder") pre-filled with your exact project numbers and currency.

Nothing is uploaded or stored on any server—it all runs locally in your browser, with `.md` export and Print/Save PDF built in. Let me know which protective clause or email template you'd want added next!
```

---

### 3D. `r/webdev` — Zero-Backend Developer Tools (RepoLaunchKit + Bounty Radar + 402Gate)
- **Title:** `I built 3 zero-backend dev tools in vanilla JS + HTML5 Canvas (Repo OG Card/README generator, 6h GitHub Actions Bounty Radar, and an HTTP 402 paywall)`
- **Body (Ready to Paste):**
```markdown
Wanted to see how far vanilla HTML/CSS/JS, HTML5 Canvas, and GitHub Actions could go without spinning up a database or auth server. Here are three developer tools I just put live:

- **RepoLaunchKit** (https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/): Fetches public repo metadata from `api.github.com` (with manual fallback), generates a `README.md` with shields.io badges, renders a crisp 1200×630 Open Graph PNG on `<canvas>` for 1-click download, and drafts launch copy.
- **Bounty Radar** (https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/): Static frontend backed by a Python GitHub Actions cron that rebuilds `data/bounties.json` and `sitemap.xml` every 6 hours with unassigned GitHub bounties, Lightning/Algora issues, and $235k+ in hackathons.
- **402Gate** (https://axionaut.github.io/GoldRush/tracks/05-402gate/): Interactive HTTP `402 Payment Required` (L402) paywall proxy & tester so APIs and MCP servers can gate routes behind per-call Lightning invoices without user accounts.

All source is static-first and runs at $0/mo hosting. Would appreciate any code/UX critique—especially on the Canvas OG card renderer and 402 header flow.
```

---

## 4. X / Twitter Launch Threads

### 4A. Master Portfolio Thread — GoldRush Command Center
**Tweet 1/6:**
```text
I launched GoldRush: a parallel portfolio of 5 zero-backend apps trying to earn 1.00000000 BTC (100M sats) using Zero-KYC Bitcoin & Lightning rails only.

Live dashboard tracking every sat:
https://axionaut.github.io/GoldRush/

Here's everything that shipped in one sprint 🧵👇
```

**Tweet 2/6 (The 1 BTC Grid):**
```text
1/ The 1 BTC Grid

In 2005 a student sold 1M pixels for $1 each.

I rebuilt it in sats:
• 100×100 interactive HTML5 Canvas (10,000 tiles)
• 10,000 sats per tile
• 10,000 × 10,000 = 1.00000000 BTC

Drag-select your block & claim it forever:
https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/
```

**Tweet 3/6 (RepoLaunchKit):**
```text
2/ RepoLaunchKit

Shipping an open-source repo with a 2-line README and no OG preview kills your launch.

Paste any GitHub URL → get:
✅ Structured README.md
✅ 1200×630 OG PNG Card (Canvas export)
✅ X thread, Show HN & Reddit drafts

https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/
```

**Tweet 4/6 (ScopeShield):**
```text
3/ ScopeShield

Freelancers lose thousands to "just one quick tweak."

Fill in deliverables + rates once → get:
📄 Print-ready SOW (change-order + kill-fee + revision cap)
🧾 Itemized Deposit Invoice
✉️ 3 Scope-Creep Pushback Emails

https://axionaut.github.io/GoldRush/tracks/03-micro-tools/scope-shield/
```

**Tweet 5/6 (Bounty Radar):**
```text
4/ Bounty Radar

A live directory of unassigned GitHub bounties, Lightning sats rewards & $235,000+ in active developer hackathons.

Auto-refreshes every 6 hours via GitHub Actions. Zero noise, free JSON feed, 250k sats/wk sponsor slot:
https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/
```

**Tweet 6/6 (402Gate):**
```text
5/ 402Gate

AI agents can't fill out Stripe forms or OAuth logins.

402Gate adds a drop-in HTTP 402 (L402) Lightning paywall in front of any API or MCP server so agents pay sats per call automatically:
https://axionaut.github.io/GoldRush/tracks/05-402gate/
```

---

### 4B. Standalone Thread — The 1 BTC Grid
**Tweet 1/3:**
```text
In 2005 a student sold 1,000,000 pixels for $1 each.

Today I launched The 1 BTC Grid:
• 10,000 permanent tiles (100×100)
• 10,000 sats per tile
• 10,000 × 10,000 sats = 1.00000000 BTC

Drag to select your coordinates, preview live on the wall, and claim via Bitcoin or Lightning ⚡

https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/
```

**Tweet 2/3:**
```text
How it works under the hood:
• Pure HTML5 Canvas with DPR scaling + collision detection
• Live hover tooltips linking straight to each builder's URL
• Zero-KYC self-custodial Bitcoin (Taproot) & Lightning settlement

No gatekeepers, no ad networks—just permanent real estate on a 100×100 wall.
```

**Tweet 3/3:**
```text
Who's claiming the first genesis blocks on the 100×100 grid?

Drop your project, open-source tool, or handle on the wall here:
https://axionaut.github.io/GoldRush/tracks/02-viral-stunt-one-btc/
```

---

### 4C. Standalone Thread — RepoLaunchKit
**Tweet 1/3:**
```text
Built a tiny zero-backend tool for devs shipping open-source repos:

Paste any GitHub URL → get:
✅ High-converting README.md with badges (free)
✅ 1200×630 OG Social Card PNG export (free)
✅ X thread opener + full launch pack

Try it in your browser (no login):
https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/
```

**Tweet 2/3:**
```text
Why I built it:
Every weekend great repos launch on HN and X with zero Open Graph image and a stub README.

RepoLaunchKit pulls public GitHub metadata, renders a clean 1200×630 social card on Canvas, and builds your entire launch kit in <60 seconds.
```

**Tweet 3/3:**
```text
Core README, OG card PNG, and X opener are 100% free.

If you want the full multi-channel `.md` launch bundle (Show HN + Product Hunt + Reddit + full X thread), you can unlock Pro for 25,000 sats—no accounts, no KYC.

Ship your next repo faster:
https://axionaut.github.io/GoldRush/tracks/03-micro-tools/repo-launch-kit/
```

---

### 4D. Standalone Thread — 402Gate
**Tweet 1/3:**
```text
HTTP 402 ("Payment Required") has been sitting in the spec since 1997 waiting for programmable money.

Meet 402Gate: a drop-in HTTP 402 / L402 Lightning paywall proxy for any API or MCP server.

Pay per call in sats. Zero accounts. Zero KYC.

https://axionaut.github.io/GoldRush/tracks/05-402gate/
```

**Tweet 2/3:**
```text
The flow:
1. Client/AI agent hits your protected route
2. 402Gate replies `HTTP 402` + Lightning invoice challenge
3. Client pays the sats and retries with proof
4. 402Gate verifies and proxies straight to your upstream API

Built for machine-to-machine payments and MCP tools.
```

**Tweet 3/3:**
```text
Test the interactive HTTP 402 request/challenge flow and configure your own paywalled endpoints here:

https://axionaut.github.io/GoldRush/tracks/05-402gate/
```
