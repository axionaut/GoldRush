# Bounty Radar — $0 Auto-Deploy Launch Kit

**Product:** Live Crypto & Open-Source Bounty Radar (`tracks/04-programmatic-assets/bounty-radar-site/`)
**Cost:** `$0/month` static hosting + `$0/month` GitHub Actions 6-hour refresh cron
**Monetization Hooks:**
1. **Featured Sponsor Card:** `250,000 sats/week` (Lightning) or `$250/week` (Stripe)
2. **Post a Bounty Modal:** Direct sponsor upsell + GitHub auto-index onboarding
3. **Daily Bounty Digest:** Lead capture list for sponsorship & high-ticket tool offers

---

## 1. Pre-Launch Checklist (5 Minutes)

1. Update [`config.js`](config.js):
   - Set `SITE_URL` to your deployed domain (e.g. `https://bounty-radar.pages.dev` or your custom domain).
   - Replace `SPONSOR_LIGHTNING_URL` (OpenNode / BTCPay / Alby checkout link) and `SPONSOR_LIGHTNING_ADDRESS`.
   - Replace `SPONSOR_STRIPE_URL` with your `$250/week` Stripe Payment Link.
   - Set `SPONSOR_EMAIL` and `DIGEST_FALLBACK_EMAIL`.
   - Optionally point `DIGEST_ENDPOINT` to a free Formspree, Buttondown, or Cloudflare Worker endpoint for 1-click API email capture.
2. Update the `<link rel="canonical">` and Open Graph URL in [`index.html`](index.html) to match `SITE_URL`.
3. Re-run the local build with your final `SITE_URL` so `sitemap.xml` and `robots.txt` reflect your domain:
   ```powershell
   $env:SITE_URL="https://bounty-radar.pages.dev"
   python tracks/04-programmatic-assets/bounty-radar-site/build_site.py
   ```

---

## 2. $0 Auto-Deploy Setup (Choose One)

### Option A: Cloudflare Pages (Recommended — Fastest Global Edge)

1. Connect your GitHub repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**.
2. Configure build settings:
   - **Production branch:** `main`
   - **Build command:** `python3 tracks/04-programmatic-assets/bounty-radar-site/build_site.py`
   - **Build output directory:** `tracks/04-programmatic-assets/bounty-radar-site`
3. Every time `.github/workflows/refresh-bounties.yml` commits updated `data/bounties.json` and `sitemap.xml` every 6 hours, Cloudflare Pages automatically redeploys in ~15 seconds at **$0/month**.

Or deploy manually via CLI:
```powershell
npx wrangler pages deploy tracks/04-programmatic-assets/bounty-radar-site --project-name bounty-radar
```

### Option B: GitHub Pages (100% Native to GitHub)

1. In your GitHub repo, go to **Settings → Actions → General → Workflow permissions** and ensure **Read and write permissions** is enabled (required for `refresh-bounties.yml` to commit refreshed feeds).
2. Go to **Settings → Pages**:
   - **Source:** Deploy from a branch (or add a Pages deploy job targeting `tracks/04-programmatic-assets/bounty-radar-site`).
   - If publishing via branch, set your Pages workflow or copy step to serve `tracks/04-programmatic-assets/bounty-radar-site` as the site root.
3. Verify the **Refresh Live Bounties** workflow in the **Actions** tab by clicking **Run workflow** (`workflow_dispatch`).

---

## 3. Sponsor Slot Fulfillment Loop

1. A dev tool, protocol, or hackathon organizer clicks **Book with Lightning (250k sats)** or **Book with Card ($250)** and sends their project URL + 120-character pitch.
2. In [`config.js`](config.js), set `FEATURED_SPONSOR.active = true`, fill in their `title`, `description`, `ctaLabel`, and `targetUrl`.
3. Commit and push — the site updates immediately and holds their slot for 7 days.

---

## 4. Distribution & Traffic Channels

- **SEO / Long-Tail:** `sitemap.xml` indexes filter views (`/?filter=hackathons`, `/?filter=algora`, `/?filter=crypto`, `/?filter=github`) and `data/bounties.json`. Submit `sitemap.xml` to Google Search Console & Bing Webmaster Tools on Day 1.
- **Launch Post (X / HN / Reddit / Stacker News):**
  > Built a zero-backend **Live Crypto & Open-Source Bounty Radar** that refreshes every 6 hours via GitHub Actions:
  > - Aggregates open unassigned GitHub issues (`💎 Bounty` / `bounty`), Algora & Lightning sats rewards
  > - Tracks `$235,000+` in active developer hackathons (Codegeist $120k, QNX $50k, Twilio $30k, Cloud9 x JetBrains $25k, Cognizant $10k)
  > - Pure static HTML/JS + `data/bounties.json` feed ($0/mo hosting)
  >
  > Live radar: [YOUR_URL]
