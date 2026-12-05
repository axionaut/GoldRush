# 402Gate — $0 Launch Kit & Distribution Playbook

**402Gate** is a Zero-KYC HTTP 402 Bitcoin Lightning / L402 paywall reverse proxy on Cloudflare Workers (`$0` free tier, up to 100,000 requests/day) paired with a static interactive configurator & simulator (`$0` GitHub Pages).

---

## 1. Pre-Launch Self-Custody Setup

1. Edit `tracks/05-402gate/config.js` and `tracks/05-402gate/wrangler.toml`:
   - Replace `BTC_ADDRESS` with your self-custody SegWit/Taproot Bitcoin address (`bc1q...` or `bc1p...`).
   - Replace `LIGHTNING_ADDRESS` with your Lightning address (e.g., `you@phoenixwallet.me` or BOLT12 offer).
   - Optionally set `BTCPAY_OR_LNBITS_URL` if you run a self-hosted BTCPay Server or LNbits instance.
2. Run the local test suite before deploying:
   ```bash
   node tracks/05-402gate/test_worker.mjs
   ```

---

## 2. $0 Cloudflare Workers Deploy (Edge L402 Proxy)

```bash
cd tracks/05-402gate

# 1. Authenticate Wrangler (one-time)
npx wrangler login

# 2. Set your HMAC-SHA256 signing secret (never commit to git)
npx wrangler secret put GATE_SECRET

# 3. Optional: set your upstream API or MCP server URL as a secret/var
npx wrangler secret put UPSTREAM_URL

# 4. Deploy to Cloudflare Workers ($0 free tier)
npx wrangler deploy
```

Verify your deployed proxy:

```bash
# Should return 200 OK { ok: true, service: "402Gate", protocol: "L402" }
curl -i https://gate402-proxy.<your-subdomain>.workers.dev/health

# Should return 402 Payment Required + WWW-Authenticate: L402 ...
curl -i https://gate402-proxy.<your-subdomain>.workers.dev/v1/data
```

---

## 3. $0 GitHub Pages Deploy (Simulator & Configurator UI)

This directory is 100% static HTML/CSS/JS (`index.html`, `styles.css`, `app.js`, `config.js`) with zero build step.

```bash
# From repo root (deploys via GitHub Pages workflow or branch)
git add tracks/05-402gate
git commit -m "Launch 402Gate HTTP 402 Lightning L402 proxy & configurator"
git push origin main
```

Live URL: `https://axionaut.github.io/GoldRush/tracks/05-402gate/`

---

## 4. Launch Copy

### Show HN Post

**Title:** `Show HN: 402Gate – Drop-in Cloudflare Worker HTTP 402 / L402 Lightning paywall proxy`

**Body:**
> I built 402Gate, a zero-dependency Cloudflare Worker ES module (~180 lines) that drops in front of any REST API or MCP server (`UPSTREAM_URL`) and enforces HTTP 402 `Payment Required` challenges using L402-style HMAC-SHA256 tokens (`Web Crypto subtle`).
>
> Why: AI agents and CLI tools shouldn't need OAuth, credit cards, or monthly SaaS subscriptions to pay 100 sats for an API call.
>
> How it works:
> - `GET /health` returns `{ ok: true, protocol: "L402" }`
> - Unauthenticated calls return `HTTP 402` with `WWW-Authenticate: L402 macaroon="...", invoice="..."` and JSON pricing metadata
> - Authorized requests (`Authorization: L402 <macaroon>:<hmac>` or `X-402-Token`) are cleanly proxied to `UPSTREAM_URL` with hop-by-hop and auth headers stripped
>
> Interactive browser simulator + 1-click `wrangler.toml` generator: https://axionaut.github.io/GoldRush/tracks/05-402gate/
>
> Happy to hear feedback on L402 header ergonomics, MCP server gating, and replay-protection patterns.

---

### Stacker News Post

**Title:** `402Gate: Put an HTTP 402 Lightning Paywall in Front of Any API or MCP Server in 60s`

**Body:**
> No Stripe, no KYC, no platform cut.
>
> **402Gate** is an open-source Cloudflare Worker reverse proxy + browser L402 sandbox:
> 1. Point `UPSTREAM_URL` at your API or AI/MCP endpoint.
> 2. Set `PRICE_SATS` and your `LIGHTNING_ADDRESS` in `wrangler.toml`.
> 3. Run `npx wrangler deploy` on Cloudflare's $0 free tier.
>
> Unauthenticated agents get a standard `402 Payment Required` + `WWW-Authenticate: L402` challenge. Signed requests (`Authorization: L402 <macaroon>:<signature>`) proxy straight through via Web Crypto HMAC-SHA256.
>
> Try the live HTTP 402 simulator (and unlock the Multi-Route Pro Kit for 50,000 sats — or test it free with `GOLDRUSH-DEMO`):
> https://axionaut.github.io/GoldRush/tracks/05-402gate/

---

### X / Twitter Launch Post

> AI agents don't have credit cards. They shouldn't need Stripe accounts or API keys either.
>
> Meet **402Gate** — a drop-in HTTP 402 Bitcoin Lightning / L402 paywall proxy on Cloudflare Workers ($0 to host, 0% platform fee, zero KYC).
>
> 1. Point `UPSTREAM_URL` at your API or MCP server
> 2. Set `PRICE_SATS` + your Lightning address
> 3. `npx wrangler deploy`
>
> Try the live browser 402 -> L402 -> 200 simulator + 1-click config generator:
> https://axionaut.github.io/GoldRush/tracks/05-402gate/
