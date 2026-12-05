# 1 BTC Grid — Zero-Cost Launch Kit

**Concept:** 100 × 100 grid = **10,000 permanent tiles**.  
**Price:** **10,000 sats per tile** (~0.0001 BTC).  
**Math:** `10,000 tiles × 10,000 sats = 100,000,000 sats = 1.00000000 BTC`.

---

## Pre-Launch Checklist (5 Minutes)

1. Edit [`config.js`](config.js) with your real endpoints:
   - `BTC_ADDRESS` (native SegWit `bc1q...` address)
   - `LIGHTNING_ADDRESS` (e.g., Alby, Strike, Wallet of Satoshi)
   - `OPENNODE_OR_BTCPAY_URL` (optional hosted Lightning/BTC checkout)
   - `STRIPE_PAYMENT_LINK` (optional USD card fallback; convert proceeds to BTC)
   - `SITE_URL` and `X_HANDLE`
2. Wipe the 4 `[DEMO]` blocks in [`data/tiles.json`](data/tiles.json) -> replace with `[]` (or claim your own genesis block).

---

## Cloudflare Workers + KV Full-Stack Deploy (Recommended)

Deploy the frontend + edge API + KV persistence in one Worker using [`worker.js`](worker.js) and [`wrangler.toml`](wrangler.toml):

1. Create the KV namespace and paste its returned `id` into [`wrangler.toml`](wrangler.toml) under `[[kv_namespaces]]`:
   ```powershell
   npx wrangler kv namespace create TILES_KV
   ```
2. Set your webhook shared secret and deploy:
   ```powershell
   npx wrangler secret put WEBHOOK_SECRET
   npx wrangler deploy
   ```
   *(Run from `tracks/02-viral-stunt-one-btc/` or pass `--config tracks/02-viral-stunt-one-btc/wrangler.toml`.)*

### Edge API Endpoints
- `GET /api/tiles` — Returns claimed tiles JSON array from `TILES_KV` (`claimed_tiles`).
- `POST /api/claim` — Validates coordinates (`0..99`), checks collisions, computes exact sats/BTC price, and stores a 1-hour pending claim (`pending:<claimId>`).
- `POST /api/webhook/stripe` & `POST /api/webhook/lightning` — Verifies `x-webhook-secret` or `Authorization: Bearer <secret>` against `WEBHOOK_SECRET`, promotes `pending:<claimId>` into `claimed_tiles` (with collision re-check), and clears the pending entry.

---

## $0 Static Deployment Options (Client-Only Fallback)

Because this app is pure HTML/CSS/JS + JSON, it runs anywhere for **$0/month**:

- **Cloudflare Pages:**
  ```powershell
  npx wrangler pages deploy tracks/02-viral-stunt-one-btc --project-name one-btc-grid
  ```
- **Vercel:**
  ```powershell
  npx vercel tracks/02-viral-stunt-one-btc --prod
  ```
- **GitHub Pages:** Push `tracks/02-viral-stunt-one-btc/` to a repo and enable Pages on `main / root`.

---

## High-Hook Launch Posts (Copy & Ship)

### 1. X / Twitter Thread Opener
> In 2005 a student sold 1,000,000 pixels for $1 each.
>
> Today I launched **The 1 BTC Grid**:
> - 10,000 permanent tiles (100×100)
> - 10,000 sats per tile
> - 10,000 × 10,000 sats = **1.00000000 BTC**
>
> Drag to claim your block, drop your brand/project/meme, pay in Lightning or card, live on the wall forever.
>
> Tiles claimed: 0 / 10,000 -> [YOUR_URL]

### 2. Hacker News (`Show HN`)
> **Title:** Show HN: The 1 BTC Grid – 10,000 tiles at 10,000 sats each (pure Canvas + static JSON)
>
> Built an updated take on The Million Dollar Homepage denominated in satoshis: 100×100 grid, 10,000 sats/tile = 1.00000000 BTC total. Pure HTML5 Canvas with DPR scaling, drag-to-select collision detection, and zero backend lock-in. Curious what builders think of the UX and sat-denominated experiment.

### 3. Stacker News (`stacker.news`)
> **Title:** 10,000 tiles × 10,000 sats = 1 BTC — Can an internet wall sell out in sats?
>
> Live link: [YOUR_URL]. Looking for the first 5 Bitcoin builders / projects to claim blocks on the genesis grid.

### 4. Reddit (`r/SideProject`, `r/Bitcoin`, `r/InternetIsBeautiful`)
> Focus on the **math + live build-in-public progress** ("Day 1: Built a 100×100 grid where every tile is 10,000 sats. Will document every claim until it hits 1.00000000 BTC or flops.").

---

## Fulfillment Loop (Until Automated Webhook)

1. Buyer selects tiles on the grid, clicks **Pay with Bitcoin / Lightning** or **Pay with Card**, and sends the generated memo (`x, y, w×h, owner, url, color`).
2. Once payment settles in your wallet/Stripe, append their JSON object to [`data/tiles.json`](data/tiles.json) and redeploy (10 seconds).
3. Tweet a screenshot of every new block to trigger FOMO and social proof for the next buyer.
