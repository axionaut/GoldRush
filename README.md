# Axionaut Digital Storefront, Free Web Tools & GoldRush x402 API

[![SkillShield CI](https://img.shields.io/endpoint?url=https%3A%2F%2Fgoldrush-x402-api.goldrush-axionaut.workers.dev%2Fv1%2Fbadge)](https://axionaut.github.io/GoldRush/skillshield/)

Live interactive browser security & financial tools, lifetime offline kits, an open-core GitHub Action, and permissionless HTTP 402 / MCP / A2A endpoints on Base USDC.

## SkillShield GitHub Action (Free Open-Core CI Scanner)

Scan your repository's `SKILL.md`, `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, `mcp*.json`, and `package.json` manifests for prompt injection, tool poisoning, install-hook RCE, and hardcoded secrets with zero dependencies:

```yaml
- name: Run SkillShield Security Scan
  uses: axionaut/GoldRush@v1
  with:
    path: "."
    fail-on: "high"
```

## Free Online Interactive Tools (Zero Signup)

- **SkillShield AI, MCP & Contract Security Scanner:** https://axionaut.github.io/GoldRush/skillshield/  
  Instant client-side risk scan for `SKILL.md` agent prompts, MCP manifests (`mcp.json` / `package.json`), GitHub repos, and EVM smart contracts, with optional full dossier + compliance certificate unlock via Card/PayPal or Base USDC.
- **Freelance Hourly Rate, Day Rate & Tax Reserve Calculator:** https://axionaut.github.io/GoldRush/finance-os/  
  Live multi-currency pricing simulator calculating break-even floor, recommended hourly/day rates, weekly retainers, monthly tax reserves, and 3-tier project quotes.
- **Job Offer & Total Compensation Comparator:** https://axionaut.github.io/GoldRush/career-kit/  
  Compare two job offers side-by-side across base salary, sign-on bonus, bonus %, equity, remote commute savings, and effective tax rate.
- **Live Command Center & Scanners:** https://axionaut.github.io/GoldRush/

## Lifetime Offline Toolkits (Gumroad — Use Code `LAUNCH25` for 25% Off)

| Kit | Includes | Link |
| --- | --- | --- |
| **Complete Solo-Pro & Career Bundle** (`$25`, `$18.75` w/ `LAUNCH25`) | Both Finance OS (`$19`) + Career Accelerator (`$15`) — save 26% | https://axionaut.gumroad.com/l/solo-pro-career-bundle/LAUNCH25 |
| **Freelance & Solo-Business Finance OS** (`$19+`) | 6-tab 471-formula Excel/Sheets dashboard + Offline PDF Invoice Studio + 6 client templates | https://axionaut.gumroad.com/l/freelance-finance-os/LAUNCH25 |
| **Free Freelance Rate & Tax Calculator** (`$0+`) | 2-tab Excel/Sheets pricing & monthly budget workbook | https://axionaut.gumroad.com/l/free-freelance-rate-calc |
| **Job Offer & Career Accelerator System** (`$15+`) | Offline ATS Resume & Cover Letter PDF Studio + 4-tab Job/Offer Tracker + 35-Q & 40-prompt Playbook | https://axionaut.gumroad.com/l/career-accelerator-kit/LAUNCH25 |
| **SkillShield Pro Security CLI + CI Kit** (`$19`) | Zero-dependency Node 18+ CLI, GitHub Actions workflow, Rule Reference + Web Unlock Key | https://axionaut.gumroad.com/l/amyws/LAUNCH25 |

## GoldRush x402 API & Streamable HTTP MCP (Base Mainnet USDC)

- **Health & Route Catalog:** https://goldrush-x402-api.goldrush-axionaut.workers.dev/health
- **OpenAPI 3.1 Spec:** https://goldrush-x402-api.goldrush-axionaut.workers.dev/openapi.json
- **x402 Discovery:** https://goldrush-x402-api.goldrush-axionaut.workers.dev/.well-known/x402
- **A2A Agent Card:** https://goldrush-x402-api.goldrush-axionaut.workers.dev/.well-known/agent-card.json
- **Streamable HTTP MCP Endpoint:** https://goldrush-x402-api.goldrush-axionaut.workers.dev/mcp
- **1ly.store Base USDC Storefront (Humans + Agents):**
  - Solana Token Safety & RugCheck Audit (`$0.01`): https://1ly.store/api/link/goldrush/solana-token-safety
  - EVM Token Safety & Honeypot Audit (`$0.01`): https://1ly.store/api/link/goldrush/evm-token-safety
  - Multi-Chain DEX Screener (`$0.005`): https://1ly.store/api/link/goldrush/dex-screener
  - Web-to-Markdown + Injection Reader (`$0.01`): https://1ly.store/api/link/goldrush/web-markdown
  - Live Crypto Prices & USD/INR FX (`$0.005`): https://1ly.store/api/link/goldrush/crypto-price-fx
- **Dynamic Shields.io Badge Endpoint:** https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/badge
- **Highlights:** 21+ live permissionless HTTP 402 endpoints (`$0.001`–`$0.50` USDC on Base `eip155:8453`) covering Solana & EVM token safety, Skill Shield security scans, web-to-markdown, domain intel, secret redaction, ETH/BTC price feeds, and Base wallet/tx lookup.
