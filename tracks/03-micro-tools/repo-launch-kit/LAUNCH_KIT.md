# RepoLaunchKit — $0 Launch & Deploy Kit

Turn any public GitHub repository URL into a high-converting `README.md`, 1200×630 OG Social Card PNG, X launch thread, Show HN pitch, Product Hunt kit, and Reddit post — running 100% client-side at **$0 hosting cost**.

---

## 1. Pre-Launch Configuration (2 Minutes)

Edit `config.js`:
1. Replace `stripePaymentLink` with your `$19` Stripe Payment Link (`https://buy.stripe.com/...`).
   - Set Stripe's post-checkout redirect / confirmation message to show your unlock key (e.g., `RLK-PRO-2026` or configure a custom success page).
2. Replace `lightningAddress` with your Lightning Address (e.g., `you@getalby.com` or `you@strike.me`).
3. Keep `demoUnlockCode: "GOLDRUSH-DEMO"` for testing, or remove/rotate it after QA.

---

## 2. $0 Static Deployment Commands

### Option A: Cloudflare Pages (Recommended — $0, global CDN)
```bash
npx wrangler pages deploy tracks/03-micro-tools/repo-launch-kit --project-name=repo-launch-kit
```

### Option B: Vercel ($0 Static Deploy)
```bash
npx vercel tracks/03-micro-tools/repo-launch-kit --prod
```

### Option C: GitHub Pages
1. Push `tracks/03-micro-tools/repo-launch-kit/` to a public repo or `gh-pages` branch.
2. Enable **Settings → Pages → Deploy from branch**.

---

## 3. Day-1 Organic Distribution Copy

### Show HN Pitch
**Title:** `Show HN: RepoLaunchKit – Paste a GitHub URL, get a README, 1200x630 OG card, and launch kit`

**First Comment:**
> Hey HN — I noticed great open-source repos keep launching with two-line READMEs and no Open Graph preview card.
>
> I built a zero-backend static web tool that pulls public repo metadata from `api.github.com` (with instant manual fallback if rate-limited) and outputs:
> - A structured `README.md` with shields.io badges
> - A live 1200×630 HTML5 Canvas OG social card with 1-click PNG export
> - Ready-to-edit X thread, Show HN, Product Hunt, and Reddit drafts
>
> Everything runs in your browser (no keys, no backend tracking). Happy to hear feedback on what sections make you actually star or try a repo.

### X / Twitter Launch Post
> Built a tiny tool for devs shipping open-source repos this weekend:
>
> Paste any GitHub URL → get:
> ✅ High-converting README.md (free)
> ✅ 1200×630 OG Social Card PNG
> ✅ X thread opener (free) + full launch pack
>
> Zero backend, runs in your browser.
> Try it here: <YOUR_DEPLOYED_URL>

### Product Hunt Tagline
`Turn any GitHub repo into a launch-ready README & social kit`
