---
name: skillshield
description: Static security firewall for AI Agent skills (SKILL.md), MCP configs (.mcp.json), and EVM transaction signing (drainer & unlimited approval guard) via live MCP & x402 endpoints.
---

# SkillShield — AI Agent, MCP & EVM Transaction Security Firewall

Use this skill whenever an AI agent or developer needs to:
- Audit a `SKILL.md`, `.mcp.json`, `mcp_config.json`, or prompt/agent manifest for supply-chain RCE (`npx`/`uvx` unpinned runners, `curl|bash`, secret exfiltration, prompt injection, over-permissive tool manifests).
- Simulate or guard an EVM transaction (`calldata`, `approve`, `setApprovalForAll`, `permit2`, drainer patterns) before signing.
- Inspect ERC-20 token approvals on an EVM wallet address.

## Live Remote MCP Server (`streamable-http`)

Connect directly to the live SkillShield / GoldRush MCP endpoint:

- **Endpoint:** `https://goldrush-x402-api.goldrush-axionaut.workers.dev/mcp`
- **Transport:** `streamable-http` (JSON-RPC 2.0)
- **Payment Protocol:** `x402` (Coinbase CDP / PayAI / OpenX402 on Base USDC) — free discovery (`tools/list`, `/health`, `/skill.md`), pay-per-call execution starting at `$0.01–$0.03` USDC.

### Available MCP Tools
1. `scan_skill_security` (`$0.02`) — Deterministic static firewall for `SKILL.md`, `.mcp.json`, and agent configs. Returns `PASS` / `WARN` / `BLOCK`, severity-ranked findings, and remediation steps.
2. `guard_evm_tx` (`$0.03`) — Pre-sign EVM transaction & drainer firewall (`approve`, `setApprovalForAll`, `Permit2`, malicious selector & unlimited allowance detection).
3. `audit_defi_protocol` (`$0.02`) — Live DeFi protocol TVL, chain exposure, and risk snapshot.
4. `fetch_crypto_market_intel` (`$0.01`) — Live multi-asset market intelligence snapshot.
5. `check_wallet_approvals` (`$0.02`) — ERC-20 allowance and approval risk check for a wallet address.

## Free Browser Tools & Leaderboard (Zero Login)
- **Interactive SkillShield Scanner:** `https://axionaut.github.io/GoldRush/skillshield/`
- **State of AI Agent & MCP Security Leaderboard (39 major repos audited):** `https://axionaut.github.io/GoldRush/skillshield/leaderboard.html`
- **SlopScore 2026 Repo Audit:** `https://axionaut.github.io/GoldRush/slopscore/`
- **TokenReceipt AI Burn Meter:** `https://axionaut.github.io/GoldRush/tokenreceipt/`
