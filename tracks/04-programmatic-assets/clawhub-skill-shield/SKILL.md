---
name: goldrush-skill-shield
description: Verify EVM tokens, GitHub repos, SKILL.md prompts, MCP manifests, npm packages, and redact secrets via GoldRush x402 API & Streamable HTTP MCP (Base USDC).
homepage: https://goldrush-x402-api.goldrush-axionaut.workers.dev/.well-known/x402
---

# GoldRush Skill Shield & Web3 Security Firewall (`x402` + `MCP`)

Autonomous zero-API-key security & due-diligence toolkit for OpenClaw / MCP agents. Free risk preview (`/v1/demo`), free MCP schema discovery (`/mcp` `initialize`, `tools/list`), and metered Base USDC (`eip155:8453`) `x402 v2` execution via `PAYMENT-SIGNATURE` header.

## Discovery & Free Inspection

- **OpenAPI 3.1 Spec**: `GET https://goldrush-x402-api.goldrush-axionaut.workers.dev/openapi.json`
- **x402 Manifest**: `GET https://goldrush-x402-api.goldrush-axionaut.workers.dev/.well-known/x402`
- **Streamable HTTP MCP**: `POST https://goldrush-x402-api.goldrush-axionaut.workers.dev/mcp` (`tools/list` free)
- **Free Prompt/Skill Preview**: `POST https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/demo`

## High-Ticket Composite Audits (`$0.10 - $0.50 USDC`)

- **`POST /v1/batch-token-shield` (`$0.10 USDC`)**: Batch GoPlus + Honeypot.is + DexScreener rug sweep across up to 25 EVM token addresses in one request (`{"chain": "base", "addresses": ["0x..."]}`).
- **`POST /v1/repo-security-bundle` (`$0.25 USDC`)**: Audit `README.md`, `SKILL.md`, `package.json` install hooks, `.well-known/mcp.json`, leaked secrets, and live `OSV.dev` npm CVEs for any public GitHub repo (`{"repo": "owner/name"}`).
- **`POST /v1/contract-trust-dossier` (`$0.50 USDC`)**: Combine GoPlus token & address security, Honeypot.is trade simulation, Sourcify contract verification, DexScreener liquidity, and optional DeFiLlama TVL (`{"address": "0x...", "chain": "base"}`).

## Metered Single-Call Utilities & Firewall (`$0.001 - $0.005 USDC`)

- `POST /v1/redact` (`$0.001`): Deterministically strip leaked keys, private keys, mnemonics, JWTs, and bearer tokens before logging.
- `GET /v1/dex-screener?chain=base&limit=10` (`$0.001`): Live Base/multi-chain DEX liquidity & boosts.
- `GET /v1/domain-intel?domain=base.org` (`$0.001`): DNS-over-HTTPS + RDAP domain age and spoofing risk.
- `GET /v1/price?asset=ETH` (`$0.001`): Multi-venue spot spread + live USD/INR FX.
- `GET /v1/wallet-balance?address=0x...` (`$0.001`): On-chain ETH + USDC balance lookup.
- `GET /v1/token-safety?address=0x...&chain=base` (`$0.002`): Single-token GoPlus + Honeypot.is + DexScreener check.
- `GET /v1/web-markdown?url=https://...` (`$0.002`): Clean HTML-to-Markdown + indirect prompt-injection scan.
- `POST /v1/scan/skill`, `/v1/scan/mcp`, `/v1/scan/package` (`$0.002`): Skill Shield supply-chain firewall.
- `POST /mcp` (`tools/call`: `$0.001` `redact_secrets`, `$0.002` `scan_skill` / `scan_mcp` / `scan_package`).
