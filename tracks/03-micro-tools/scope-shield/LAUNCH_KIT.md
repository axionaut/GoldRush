# ScopeShield — $0 Launch & Deploy Kit

Interactive **Statement of Work (SOW) + Deposit Invoice + Scope-Creep Pushback Email Generator** for freelancers, designers, and indie agencies. Runs 100% client-side at **$0 hosting cost**.

---

## 1. Pre-Launch Configuration (2 Minutes)

Edit `config.js`:
1. Replace `stripePaymentLink` with your `$15` Stripe Payment Link (`https://buy.stripe.com/...`).
2. Replace `lightningAddress` with your Lightning Address (`you@getalby.com`).
3. Keep `demoUnlockCode: "GOLDRUSH-DEMO"` for testing, then rotate for production if desired.

---

## 2. $0 Static Deployment Commands

### Option A: Cloudflare Pages ($0, Global Edge CDN)
```bash
npx wrangler pages deploy tracks/03-micro-tools/scope-shield --project-name=scope-shield
```

### Option B: Vercel ($0 Static Deploy)
```bash
npx vercel tracks/03-micro-tools/scope-shield --prod
```

### Option C: GitHub Pages
Push `tracks/03-micro-tools/scope-shield/` to a repo and enable **Settings → Pages → Deploy from branch**.

---

## 3. Day-1 Organic Launch Copy

### Reddit (`r/freelance` / `r/webdev`)
**Title:** `I built a free browser tool that generates an airtight SOW (with revision cap & kill-fee), deposit invoice, and 3 scope-creep pushback emails in 2 minutes`

**Body:**
> Every time I see freelancers get burned on here, it's the same three things: no deposit before kickoff, vague "we'll iterate until you're happy" revisions, and awkward emails when the client asks for extra features for free.
>
> So I built **ScopeShield** — a zero-login, browser-only generator where you plug in your deliverables, deposit % (e.g. 50/50), revision cap, hourly overage rate, and kill-fee %, and it live-renders:
> 1. A clean, print-to-PDF **Statement of Work** with Change-Order & Kill-Fee clauses
> 2. A matching **Deposit Invoice** with Bank / Stripe / BTC / Lightning rails
> 3. **3 copy-ready Scope-Creep Pushback Emails** ("Polite Change-Order Quote", "Revision Cap Reached", "Deposit Reminder") pre-filled with your exact project numbers.
>
> Link: `<YOUR_DEPLOYED_URL>`
>
> Zero backend, nothing gets stored on any server. Let me know which clause you'd add next!

### X / Twitter Launch Post
> Freelancers lose thousands to "just one quick tweak."
>
> Built ScopeShield — fill in your deliverables + rates once and get:
> 📄 Airtight SOW (change-order + kill-fee + revision cap)
> 🧾 Itemized 50% Deposit Invoice (Print / PDF)
> ✉️ 3 copy-paste Scope-Creep Pushback Emails
>
> 100% browser-based, $0 signup: <YOUR_DEPLOYED_URL>
