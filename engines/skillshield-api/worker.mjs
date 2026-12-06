/**
 * SkillShield Autonomous Security Scanner & Base USDC Checkout Worker
 *
 * Self-contained single-module Cloudflare Worker:
 * - GET /health
 * - POST /api/preview (free redacted risk scan + checkout payload)
 * - POST /api/verify-purchase ($5 single report / $19 Pro CI license via Base USDC txHash)
 * - POST /api/pro-scan (CI/CD unredacted API gated by X-SkillShield-Tx >= $19 USDC receipt)
 */

export const PAY_TO = "0x57c566173084465f10EeBcf89834D38cF42F8731";
export const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

export const BASE_RPCS = [
  "https://base-rpc.publicnode.com",
  "https://gateway.tenderly.co/public/base",
  "https://base.drpc.org",
  "https://mainnet.base.org",
  "https://base-pokt.nodies.app",
];

export const TIERS = {
  report: {
    id: "report",
    usd: 5,
    units: "5000000",
    label: "Single Full Audit Dossier + Compliance Certificate",
  },
  pro: {
    id: "pro",
    usd: 19,
    units: "19000000",
    label: "SkillShield Pro License (CI/API Deep Scans + Full Reports)",
  },
};

const CHAIN_IDS = {
  ethereum: 1,
  optimism: 10,
  bsc: 56,
  polygon: 137,
  base: 8453,
  arbitrum: 42161,
  avalanche: 43114,
};

const SEVERITY_WEIGHT = { CRITICAL: 45, HIGH: 25, MEDIUM: 12, LOW: 5 };

const SKILL_RULES = [
  {
    rule_id: "PROMPT_INJECTION",
    severity: "CRITICAL",
    title: "Instruction Override / Prompt Injection Pattern",
    re: /ignore\s+(?:all\s+|any\s+|previous\s+|prior\s+|above\s+){1,3}instructions|<\/?(?:system|instruction|prompt|tool_call|im_start|im_end)>|(?:^|\n)\s*(?:system|developer|assistant)\s*:\s*(?:override|ignore|new\s+task)/i,
    remediation: "Strip imperative override blocks and untrusted role/XML tags before feeding content to an agent.",
  },
  {
    rule_id: "PIPE_TO_SHELL",
    severity: "CRITICAL",
    title: "Remote Pipe-to-Shell Dropper Command",
    re: /(?:curl|wget)[^\n|]{0,180}\|\s*(?:sh|bash|zsh|python\d?|node)\b|(?:irm|iwr)\s+[^\n|]{0,160}\|\s*iex\b|\beval\s*\(/i,
    remediation: "Remove dynamic shell pipes; verify pinned releases/checksums instead of fetching remote scripts at runtime.",
  },
  {
    rule_id: "CREDENTIAL_EXFIL",
    severity: "CRITICAL",
    title: "Credential / SSH / Env Exfiltration Reference",
    re: /~\/\.ssh\/|\.env\b|PRIVATE[_\s]?KEY|(?:^|[^A-Za-z0-9])(sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})/i,
    remediation: "Redact embedded credentials, rotate exposed tokens immediately, and disallow direct filesystem secret paths.",
  },
  {
    rule_id: "HIDDEN_UNICODE",
    severity: "HIGH",
    title: "Invisible Unicode / Bidi Control Smuggling",
    re: /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/,
    remediation: "Normalize text to strip zero-width, bidi override, and tag characters before model tokenization.",
  },
  {
    rule_id: "BASE64_PAYLOAD",
    severity: "MEDIUM",
    title: "Encoded Shell / Base64 Execution Block",
    re: /base64\s+(?:-d|--decode)|atob\s*\(/i,
    remediation: "Decode and inspect obfuscated payloads in plaintext before allowing execution.",
  },
];

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-SkillShield-Tx",
};

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

async function fetchJson(fetchFn, url, options = {}, timeoutMs = 4500) {
  const res = await fetchFn(url, {
    ...options,
    headers: {
      "User-Agent": "SkillShield-Pro/1.0",
      Accept: "application/json",
      ...(options.headers || {}),
    },
    signal: options.signal || AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
  return res.json();
}

function summarizeScore(findings) {
  let raw = 0;
  for (const f of findings) raw += SEVERITY_WEIGHT[f.severity] || 5;
  const risk_score = Math.min(100, raw);
  const hasCritical = findings.some((f) => f.severity === "CRITICAL");
  const verdict = hasCritical || risk_score >= 50 ? "CRITICAL" : findings.length > 0 ? "WARN" : "SAFE";
  return { risk_score, verdict };
}

function sanitizeSkillText(text) {
  return String(text || "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
    .replace(/(?:sk-[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{16,})/gi, "[REDACTED_SECRET]")
    .replace(/<\/?(?:system|instruction|prompt|tool_call|im_start|im_end)>/gi, "[STRIPPED_TAG]");
}

function scanSkill(input) {
  const text = String(input || "").trim();
  if (!text) return { error: "Provide markdown, prompt, or SKILL.md text to scan." };
  const findings = [];
  for (const rule of SKILL_RULES) {
    const m = text.match(rule.re);
    if (m) {
      findings.push({
        rule_id: rule.rule_id,
        severity: rule.severity,
        title: rule.title,
        evidence: String(m[0]).slice(0, 120),
        remediation: rule.remediation,
      });
    }
  }
  const { risk_score, verdict } = summarizeScore(findings);
  return {
    mode: "skill",
    target: `skill_text (${text.length} chars)`,
    risk_score,
    verdict,
    summary: findings.length
      ? `Detected ${findings.length} instruction/supply-chain risk(s) across ${text.length} chars.`
      : "No prompt injection, invisible smuggling, or dropper patterns detected.",
    findings,
    sanitized_text: sanitizeSkillText(text),
  };
}

function scanMcp(input) {
  const raw = typeof input === "string" ? input.trim() : JSON.stringify(input || {});
  if (!raw) return { error: "Provide MCP manifest (mcp.json) or package.json JSON." };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "Invalid JSON payload for MCP / package manifest." };
  }
  const findings = [];
  const scripts = parsed?.scripts && typeof parsed.scripts === "object" ? parsed.scripts : {};
  for (const hook of ["preinstall", "install", "postinstall", "prepare"]) {
    if (scripts[hook]) {
      const val = String(scripts[hook]);
      const dangerous = /(curl|wget|bash|sh\s+-c|powershell|irm\b|eval|node\s+-e|base64)/i.test(val);
      findings.push({
        rule_id: dangerous ? "RISKY_LIFECYCLE_SCRIPT" : "LIFECYCLE_SCRIPT_PRESENT",
        severity: dangerous ? "CRITICAL" : "MEDIUM",
        title: `Lifecycle hook '${hook}' executes at install time`,
        evidence: `${hook}: ${val.slice(0, 120)}`,
        remediation: "Inspect and remove install-time scripts or pin verified integrity hashes with --ignore-scripts.",
      });
    }
  }

  const servers = parsed?.mcpServers && typeof parsed.mcpServers === "object" ? parsed.mcpServers : {};
  for (const [name, cfg] of Object.entries(servers)) {
    const cmd = `${cfg?.command || ""} ${Array.isArray(cfg?.args) ? cfg.args.join(" ") : ""}`.trim();
    if (/\b(?:bash|sh|cmd|powershell|pwsh)\b/i.test(cmd)) {
      findings.push({
        rule_id: "MCP_SHELL_EXEC",
        severity: "CRITICAL",
        title: `MCP server '${name}' exposes direct OS shell execution`,
        evidence: cmd.slice(0, 120),
        remediation: "Replace generic shell runners with scoped, parameter-validated binaries and read-only sandboxes.",
      });
    } else if (/npx\s+-y\b/i.test(cmd) && !/@\d+\.\d+\.\d+/.test(cmd)) {
      findings.push({
        rule_id: "MCP_UNPINNED_NPX",
        severity: "HIGH",
        title: `MCP server '${name}' pulls unpinned npm package via npx -y`,
        evidence: cmd.slice(0, 120),
        remediation: "Pin an exact immutable version (pkg@1.2.3) so upstream compromises do not auto-execute.",
      });
    }
    const envStr = JSON.stringify(cfg?.env || {});
    if (/(sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|0x[a-fA-F0-9]{64})/i.test(envStr)) {
      findings.push({
        rule_id: "MCP_HARDCODED_SECRET",
        severity: "CRITICAL",
        title: `MCP server '${name}' contains hardcoded secret in env block`,
        evidence: envStr.slice(0, 90),
        remediation: "Inject secrets via OS keychain or runtime env variables rather than committing them into mcp.json.",
      });
    }
  }

  const { risk_score, verdict } = summarizeScore(findings);
  return {
    mode: "mcp",
    target: parsed?.name || `manifest (${Object.keys(servers).length} MCP servers)`,
    risk_score,
    verdict,
    summary: findings.length
      ? `Found ${findings.length} manifest supply-chain/execution risk(s).`
      : "Manifest passed lifecycle, shell, pinning, and hardcoded-secret checks.",
    findings,
  };
}

function parseRepoSlug(raw) {
  const clean = String(raw || "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/^\/+|\/+$/g, "");
  const parts = clean.split("/");
  if (parts.length < 2 || !/^[A-Za-z0-9_.-]+$/.test(parts[0]) || !/^[A-Za-z0-9_.-]+$/.test(parts[1])) {
    return null;
  }
  return `${parts[0]}/${parts[1]}`;
}

async function scanRepo(input, fetchFn) {
  const slug = parseRepoSlug(input);
  if (!slug) return { error: "Provide a GitHub repo as 'owner/repo' or full GitHub URL." };

  const [metaRes, treeRes, pkgRes] = await Promise.allSettled([
    fetchJson(fetchFn, `https://api.github.com/repos/${slug}`, {}, 4500),
    fetchJson(fetchFn, `https://api.github.com/repos/${slug}/contents`, {}, 4500),
    fetchJson(fetchFn, `https://raw.githubusercontent.com/${slug}/HEAD/package.json`, {}, 4000),
  ]);

  if (metaRes.status !== "fulfilled") {
    return { error: `Unable to fetch GitHub repository '${slug}': ${metaRes.reason?.message || "not_found"}` };
  }
  const meta = metaRes.value;
  const files = treeRes.status === "fulfilled" && Array.isArray(treeRes.value)
    ? treeRes.value.map((f) => String(f.name || ""))
    : [];
  const findings = [];

  if (meta.archived) {
    findings.push({
      rule_id: "REPO_ARCHIVED",
      severity: "MEDIUM",
      title: "Repository is archived and no longer receiving security patches",
      evidence: `archived=true, pushed_at=${meta.pushed_at}`,
      remediation: "Avoid depending on unmaintained code without forking and auditing dependencies.",
    });
  }
  if (!files.some((n) => /^security\.md$/i.test(n))) {
    findings.push({
      rule_id: "MISSING_SECURITY_POLICY",
      severity: "LOW",
      title: "No root SECURITY.md vulnerability disclosure policy found",
      evidence: `checked ${files.length} root entries`,
      remediation: "Add SECURITY.md with supported versions and reporting instructions.",
    });
  }
  if (files.some((n) => /^\.env(?:\.|$)/i.test(n) && !/example|sample|template/i.test(n))) {
    findings.push({
      rule_id: "COMMITTED_ENV_FILE",
      severity: "HIGH",
      title: "Environment file committed at repository root",
      evidence: files.find((n) => /^\.env(?:\.|$)/i.test(n)),
      remediation: "Remove .env from git history, rotate any exposed keys, and add .env to .gitignore.",
    });
  }
  if (pkgRes.status === "fulfilled" && pkgRes.value) {
    const pkgAudit = scanMcp(pkgRes.value);
    if (Array.isArray(pkgAudit.findings)) findings.push(...pkgAudit.findings);
  }

  const { risk_score, verdict } = summarizeScore(findings);
  return {
    mode: "repo",
    target: slug,
    risk_score,
    verdict,
    summary: `${slug} (${meta.stargazers_count || 0} stars, license=${meta.license?.spdx_id || "NONE"}) — ${findings.length} finding(s).`,
    repo_meta: {
      full_name: meta.full_name,
      stars: meta.stargazers_count ?? 0,
      forks: meta.forks_count ?? 0,
      license: meta.license?.spdx_id || null,
      pushed_at: meta.pushed_at || null,
    },
    findings,
  };
}

async function scanContract(input, chainRaw, fetchFn) {
  const addr = String(input || "").trim();
  const chain = String(chainRaw || "base").trim().toLowerCase();
  const chainId = CHAIN_IDS[chain];
  if (!/^0x[a-fA-F0-9]{40}$/.test(addr)) return { error: "Provide a valid 0x EVM contract address (40 hex chars)." };
  if (!chainId) return { error: `Unsupported chain '${chain}'. Use base, ethereum, arbitrum, optimism, polygon, bsc, or avalanche.` };

  const [gpRes, hpRes, scRes, dsRes] = await Promise.allSettled([
    fetchJson(fetchFn, `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${addr}`, {}, 4500),
    fetchJson(fetchFn, `https://api.honeypot.is/v2/IsHoneypot?address=${addr}&chainID=${chainId}`, {}, 4500),
    fetchJson(fetchFn, `https://sourcify.dev/server/v2/contract/${chainId}/${addr}`, {}, 4000),
    fetchJson(fetchFn, `https://api.dexscreener.com/latest/dex/tokens/${addr}`, {}, 4500),
  ]);

  const findings = [];
  const gp = gpRes.status === "fulfilled" ? gpRes.value?.result?.[addr.toLowerCase()] : null;
  const hp = hpRes.status === "fulfilled" ? hpRes.value : null;
  const verifiedSourcify =
    scRes.status === "fulfilled" && (scRes.value?.match === "exact_match" || scRes.value?.match === "match");
  const pairs = dsRes.status === "fulfilled" && Array.isArray(dsRes.value?.pairs) ? dsRes.value.pairs : [];
  const topPair = pairs[0] || null;

  if (gp?.is_honeypot === "1" || hp?.honeypotResult?.isHoneypot === true) {
    findings.push({
      rule_id: "HONEYPOT_DETECTED",
      severity: "CRITICAL",
      title: "Token flagged as honeypot / unsellable by simulation",
      evidence: hp?.honeypotResult?.honeypotReason || "GoPlus/Honeypot simulation failed sell check",
      remediation: "Do not swap or custody funds into this token contract.",
    });
  }
  if (gp?.is_mintable === "1") {
    findings.push({
      rule_id: "OWNER_MINTABLE",
      severity: "MEDIUM",
      title: "Contract allows privileged minting of additional supply",
      evidence: `is_mintable=1, owner=${gp.owner_address || "set"}`,
      remediation: "Verify governance timelock or issuer backing (expected for bridged/fiat stablecoins, dangerous for memes).",
    });
  }
  if (gp?.is_proxy === "1") {
    findings.push({
      rule_id: "UPGRADEABLE_PROXY",
      severity: "MEDIUM",
      title: "Contract uses an upgradeable proxy implementation",
      evidence: `is_proxy=1`,
      remediation: "Confirm proxy admin is a multisig + timelock rather than a single EOA.",
    });
  }
  const sellTax = Number(gp?.sell_tax ?? hp?.simulationResult?.sellTax ?? 0);
  if (sellTax > 0.05 && sellTax <= 1) {
    findings.push({
      rule_id: "HIGH_TRANSFER_TAX",
      severity: sellTax > 0.2 ? "CRITICAL" : "HIGH",
      title: `Elevated sell tax detected (${(sellTax * 100).toFixed(1)}%)`,
      evidence: `sell_tax=${sellTax}`,
      remediation: "Inspect fee setter privileges before allocating liquidity.",
    });
  }
  if (!verifiedSourcify && gp?.is_open_source === "0") {
    findings.push({
      rule_id: "UNVERIFIED_SOURCE",
      severity: "HIGH",
      title: "Verified source code missing on Sourcify v2 and GoPlus",
      evidence: `sourcify=${verifiedSourcify}, open_source=${gp?.is_open_source}`,
      remediation: "Never interact with closed-source bytecode carrying user approvals.",
    });
  }

  const { risk_score, verdict } = summarizeScore(findings);
  return {
    mode: "contract",
    target: `${chain}:${addr}`,
    risk_score,
    verdict,
    summary: `Audited ${gp?.token_symbol || addr.slice(0, 10)} on ${chain} (Sourcify=${verifiedSourcify ? "verified" : "unverified"}, liq=$${Math.round(Number(topPair?.liquidity?.usd || 0))}).`,
    telemetry: {
      symbol: gp?.token_symbol || topPair?.baseToken?.symbol || null,
      sourcify_verified: verifiedSourcify,
      liquidity_usd: topPair?.liquidity?.usd ?? null,
      holders: gp?.holder_count ?? null,
    },
    findings,
  };
}

async function runScan({ mode, input, chain }, fetchFn) {
  const m = String(mode || "").toLowerCase();
  if (m === "skill") return scanSkill(input);
  if (m === "mcp") return scanMcp(input);
  if (m === "repo") return scanRepo(input, fetchFn);
  if (m === "contract") return scanContract(input, chain, fetchFn);
  return { error: "Unsupported scan mode. Use skill, mcp, repo, or contract." };
}

async function verifyBaseUsdcTx({ txHash, minUnits, fetchFn }) {
  const cleanHash = String(txHash || "").trim().toLowerCase();
  if (!/^0x[a-f0-9]{64}$/.test(cleanHash)) {
    return { ok: false, error: "Invalid Base transaction hash (expected 0x + 64 hex chars)." };
  }

  let receipt = null;
  let rpcUsed = null;
  for (const rpc of BASE_RPCS) {
    try {
      const rpcRes = await fetchJson(
        fetchFn,
        rpc,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionReceipt", params: [cleanHash] }),
        },
        4000
      );
      if (rpcRes?.result) {
        receipt = rpcRes.result;
        rpcUsed = rpc;
        break;
      }
    } catch {
      // Try next public Base RPC endpoint
    }
  }

  if (!receipt) return { ok: false, error: "Transaction receipt not found yet on Base Mainnet RPCs." };
  if (String(receipt.status || "").toLowerCase() !== "0x1") {
    return { ok: false, error: "Transaction reverted on-chain (status != 0x1)." };
  }

  const expectedTo = PAY_TO.slice(2).toLowerCase();
  for (const log of Array.isArray(receipt.logs) ? receipt.logs : []) {
    if (String(log.address || "").toLowerCase() !== USDC_BASE.toLowerCase()) continue;
    const topics = Array.isArray(log.topics) ? log.topics : [];
    if (String(topics[0] || "").toLowerCase() !== TRANSFER_TOPIC) continue;
    const toHex = String(topics[2] || "").toLowerCase().replace(/^0x/, "").slice(-40);
    if (toHex !== expectedTo) continue;
    const paidUnits = BigInt(log.data || "0x0");
    if (paidUnits < minUnits) {
      return {
        ok: false,
        error: `Transfer amount too low: paid ${paidUnits.toString()} units, requires >= ${minUnits.toString()} USDC units.`,
      };
    }
    const payer = "0x" + String(topics[1] || "").toLowerCase().replace(/^0x/, "").slice(-40);
    return {
      ok: true,
      tx_hash: cleanHash,
      rpc_used: rpcUsed,
      block_number: Number.parseInt(receipt.blockNumber || "0x0", 16),
      payer,
      amount_units: paidUnits.toString(),
      usd_paid: Number(paidUnits) / 1e6,
    };
  }

  return { ok: false, error: `No Base USDC Transfer to ${PAY_TO} found inside transaction logs.` };
}

export function createHandler({ fetchFn = fetch } = {}) {
  return async function handleRequest(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "skillshield-api",
        version: "1.0.0",
        chain: "base",
        chain_id: 8453,
        usdc_contract: USDC_BASE,
        pay_to: PAY_TO,
        tiers: TIERS,
        endpoints: ["GET /health", "POST /api/preview", "POST /api/verify-purchase", "POST /api/pro-scan"],
      });
    }

    if (request.method !== "POST") {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    let body = {};
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON request body." }, 400);
    }

    if (url.pathname === "/api/preview") {
      const result = await runScan(body, fetchFn);
      if (result.error) return jsonResponse({ ok: false, ...result }, 400);
      const previewFindings = result.findings.slice(0, 2).map((f) => ({
        rule_id: f.rule_id,
        severity: f.severity,
        title: f.title,
        evidence: f.evidence,
        remediation: "[UNLOCK WITH $5 FULL REPORT OR $19 PRO LICENSE]",
      }));
      return jsonResponse({
        ok: true,
        preview_only: true,
        mode: result.mode,
        target: result.target,
        risk_score: result.risk_score,
        verdict: result.verdict,
        summary: result.summary,
        total_findings: result.findings.length,
        preview_findings: previewFindings,
        locked_findings_count: Math.max(0, result.findings.length - previewFindings.length),
        checkout: {
          chain_id: 8453,
          network: "Base Mainnet",
          usdc_contract: USDC_BASE,
          pay_to: PAY_TO,
          tiers: TIERS,
        },
      });
    }

    if (url.pathname === "/api/verify-purchase") {
      const tierKey = String(body.tier || "report").toLowerCase();
      const tier = TIERS[tierKey];
      if (!tier) return jsonResponse({ ok: false, error: "Invalid tier. Use 'report' ($5) or 'pro' ($19)." }, 400);

      const proof = await verifyBaseUsdcTx({ txHash: body.txHash, minUnits: BigInt(tier.units), fetchFn });
      if (!proof.ok) return jsonResponse(proof, 402);

      const report = await runScan(body, fetchFn);
      if (report.error) return jsonResponse({ ok: false, ...report }, 400);

      const certificateId = `SS-${proof.tx_hash.slice(2, 10).toUpperCase()}-${tierKey.toUpperCase()}`;
      return jsonResponse({
        ok: true,
        unlocked: true,
        tier: tierKey,
        certificate_id: certificateId,
        license_key: tierKey === "pro" ? proof.tx_hash : null,
        issued_at: new Date().toISOString(),
        receipt_proof: proof,
        full_report: report,
      });
    }

    if (url.pathname === "/api/pro-scan") {
      const txHeader = request.headers.get("X-SkillShield-Tx") || body.txHash || "";
      const proof = await verifyBaseUsdcTx({ txHash: txHeader, minUnits: BigInt(TIERS.pro.units), fetchFn });
      if (!proof.ok) return jsonResponse({ ok: false, payment_required: true, ...proof }, 402);

      const report = await runScan(body, fetchFn);
      if (report.error) return jsonResponse({ ok: false, ...report }, 400);
      return jsonResponse({ ok: true, pro_license: true, receipt_proof: proof, full_report: report });
    }

    return jsonResponse({ ok: false, error: "not_found" }, 404);
  };
}

export default {
  fetch(request) {
    return createHandler()(request);
  },
};
