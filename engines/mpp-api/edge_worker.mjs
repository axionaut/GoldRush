// SkillShield MPP (Tempo) Edge Security API — Zero-Dependency Cloudflare Worker
// Implements MPP draft-httpauth-payment-00 + Tempo mainnet (chain 4217) USDC.e/OUSD/pathUSD charge
// + SQLite Durable Object atomic replay guard + mppscan.com/merchants.md OpenAPI 3.1 discovery.

import { scanSkillMarkdown } from "./skill_shield.mjs";
import { createTxGuardRoutes } from "./tx_guard.mjs";

const DEFAULT_PAY_TO = "0x57c566173084465f10EeBcf89834D38cF42F8731";
const DEFAULT_REALM = "skillshield-mpp-api.goldrush-axionaut.workers.dev";
const TEMPO_CHAIN_ID = 4217;
const TEMPO_RPC_URL = "https://rpc.tempo.xyz";
const TEMPO_USDC_E = "0x20C000000000000000000000b9537d11c60E8b50";
const TEMPO_OUSD = "0x20c0000000000000000000006a37DA5C996874BE";
const TEMPO_PATH_USD = "0x20c0000000000000000000000000000000000000";
const ALLOWED_CURRENCIES = new Set([
  TEMPO_USDC_E.toLowerCase(),
  TEMPO_OUSD.toLowerCase(),
  TEMPO_PATH_USD.toLowerCase(),
]);
const ERC20_TRANSFER_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

const ROUTES = {
  "POST /v1/scan-skill": {
    priceUsd: "0.003",
    amountRaw: "3000",
    description: "Deterministic static security firewall for SKILL.md, .mcp.json, and agent manifests",
  },
  "POST /v1/tx-sign-guard": {
    priceUsd: "0.005",
    amountRaw: "5000",
    description: "Pre-sign EVM transaction & drainer firewall (unlimited approve, setApprovalForAll, Permit2)",
  },
  "GET /v1/wallet-approvals": {
    priceUsd: "0.004",
    amountRaw: "4000",
    description: "ERC-20 token approval & allowance risk scanner for any EVM wallet address",
  },
  "POST /v1/safe-extract": {
    priceUsd: "0.002",
    amountRaw: "2000",
    description: "SSRF-safe web page to clean Markdown extractor with prompt-injection & exfiltration scanning",
  },
  "GET /v1/token-risk": {
    priceUsd: "0.003",
    amountRaw: "3000",
    description: "Deterministic EVM token honeypot, tax, mintability, proxy, and owner-risk security audit via GoPlus",
  },
};

const SUPPORTED_TOKEN_RISK_CHAINS = new Set([1, 8453, 42161, 137, 56, 10]);

export function validateSafePublicUrl(rawUrl) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return { ok: false, error: "Missing required string field: url" };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: "Invalid URL format" };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: `Blocked non-HTTP(S) scheme: ${parsed.protocol}` };
  }

  let host = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (host.startsWith("[") && host.endsWith("]")) {
    host = host.slice(1, -1);
  }
  if (!host) {
    return { ok: false, error: "Blocked empty hostname" };
  }

  // Block localhost & local domains
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, error: `SSRF blocked local hostname: ${host}` };
  }

  // Block IPv6 loopback, unspecified, link-local, unique-local, and IPv4-mapped private addresses
  if (
    host === "::1" ||
    host === "::" ||
    host === "0:0:0:0:0:0:0:1" ||
    host === "0:0:0:0:0:0:0:0" ||
    host.startsWith("fe80:") ||
    host.startsWith("fc") && host.includes(":") ||
    host.startsWith("fd") && host.includes(":") ||
    host.startsWith("::ffff:")
  ) {
    return { ok: false, error: `SSRF blocked IPv6 address: ${host}` };
  }

  // Block raw integer/hex IP encodings (e.g., 2130706433 or 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) {
    return { ok: false, error: `SSRF blocked numeric IP host: ${host}` };
  }

  // Block IPv4 loopback, private, link-local, CGNAT, and 0.0.0.0/8
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if (a > 255 || b > 255 || c > 255 || d > 255) {
      return { ok: false, error: `Invalid IPv4 address: ${host}` };
    }
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 100 && b >= 64 && b <= 127)
    ) {
      return { ok: false, error: `SSRF blocked private/reserved IPv4 address: ${host}` };
    }
  }

  return { ok: true, url: parsed.toString() };
}

function decodeHtmlEntities(str) {
  return String(str ?? "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    });
}

function stripInvisibleUnicode(str) {
  return String(str ?? "")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "")
    .replace(/[\u{E0000}-\u{E007F}]/gu, "");
}

function htmlToCleanMarkdown(rawHtml, maxChars) {
  const bounded = String(rawHtml ?? "").slice(0, 512000);
  const titleMatch = bounded.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = stripInvisibleUnicode(decodeHtmlEntities(titleMatch ? titleMatch[1] : ""))
    .replace(/\s+/g, " ")
    .trim();

  let body = bounded;
  const bodyMatch = bounded.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) body = bodyMatch[1];

  // Strip scripts, styles, noscript, comments, and hidden display:none / visibility:hidden snippets
  body = body
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(
      /<([a-z0-9]+)\b[^>]*style\s*=\s*["'][^"']*(?:display\s*:\s*none|visibility\s*:\s*hidden)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi,
      " "
    )
    .replace(/<([a-z0-9]+)\b[^>]*\bhidden(?:\s*=\s*(?:["'][^"']*["']|[^\s>]+))?[^>]*>[\s\S]*?<\/\1>/gi, " ");

  // Convert basic HTML structure to Markdown-friendly text
  body = body
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, "\n\n# $1\n\n")
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, "\n\n## $1\n\n")
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, "\n\n### $1\n\n")
    .replace(/<h[4-6]\b[^>]*>([\s\S]*?)<\/h[4-6]>/gi, "\n\n#### $1\n\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|main|header|footer|tr|blockquote|pre|ul|ol)>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");

  body = stripInvisibleUnicode(decodeHtmlEntities(body))
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const markdown = body.length > maxChars ? body.slice(0, maxChars) : body;
  return { title, markdown };
}

function normalizeGoPlusTokenRisk(chainId, address, info) {
  const is_honeypot = info.is_honeypot === "1";
  const buy_tax = Number.isFinite(parseFloat(info.buy_tax)) ? parseFloat(info.buy_tax) : 0;
  const sell_tax = Number.isFinite(parseFloat(info.sell_tax)) ? parseFloat(info.sell_tax) : 0;
  const is_mintable = info.is_mintable === "1";
  const is_proxy = info.is_proxy === "1";
  const is_open_source = info.is_open_source === "1";
  const owner_change_balance = info.owner_change_balance === "1";

  const red_flags = [];
  let score = 0;

  if (is_honeypot) {
    score += 100;
    red_flags.push("HONEYPOT_DETECTED: Token is flagged as a honeypot");
  }
  if (owner_change_balance) {
    score += 45;
    red_flags.push("OWNER_CHANGE_BALANCE: Owner can arbitrarily modify holder balances");
  }
  if (info.selfdestruct === "1") {
    score += 45;
    red_flags.push("SELFDESTRUCT: Contract can self-destruct");
  }
  if (info.cannot_sell_all === "1") {
    score += 40;
    red_flags.push("CANNOT_SELL_ALL: Holders cannot sell their full token balance");
  }
  if (info.can_take_back_ownership === "1") {
    score += 35;
    red_flags.push("RECLAIMABLE_OWNERSHIP: Owner can reclaim renounced ownership");
  }
  if (info.hidden_owner === "1") {
    score += 30;
    red_flags.push("HIDDEN_OWNER: Contract has a hidden owner");
  }
  if (!is_open_source) {
    score += 30;
    red_flags.push("UNVERIFIED_SOURCE: Contract source code is not open-source");
  }
  if (sell_tax >= 0.5) {
    score += 60;
    red_flags.push(`EXTREME_SELL_TAX: Sell tax is ${(sell_tax * 100).toFixed(1)}%`);
  } else if (sell_tax >= 0.1) {
    score += 30;
    red_flags.push(`HIGH_SELL_TAX: Sell tax is ${(sell_tax * 100).toFixed(1)}%`);
  } else if (sell_tax > 0.05) {
    score += 15;
    red_flags.push(`ELEVATED_SELL_TAX: Sell tax is ${(sell_tax * 100).toFixed(1)}%`);
  }
  if (buy_tax >= 0.5) {
    score += 50;
    red_flags.push(`EXTREME_BUY_TAX: Buy tax is ${(buy_tax * 100).toFixed(1)}%`);
  } else if (buy_tax >= 0.1) {
    score += 25;
    red_flags.push(`HIGH_BUY_TAX: Buy tax is ${(buy_tax * 100).toFixed(1)}%`);
  } else if (buy_tax > 0.05) {
    score += 10;
    red_flags.push(`ELEVATED_BUY_TAX: Buy tax is ${(buy_tax * 100).toFixed(1)}%`);
  }
  if (is_mintable) {
    score += 15;
    red_flags.push("MINTABLE: Token supply can be minted by a privileged role");
  }
  if (is_proxy) {
    score += 10;
    red_flags.push("UPGRADEABLE_PROXY: Token contract uses an upgradeable proxy");
  }
  if (info.transfer_pausable === "1") {
    score += 15;
    red_flags.push("TRANSFER_PAUSABLE: Token transfers can be paused");
  }
  if (info.is_blacklisted === "1") {
    score += 15;
    red_flags.push("BLACKLIST_FUNCTION: Contract can blacklist holder addresses");
  }

  const risk_score = Math.min(100, score);
  let verdict = "PASS";
  if (is_honeypot || owner_change_balance || risk_score >= 60) {
    verdict = "BLOCK";
  } else if (risk_score >= 20 || red_flags.length > 0) {
    verdict = "WARN";
  }

  return {
    chain_id: chainId,
    address,
    token_name: String(info.token_name || ""),
    token_symbol: String(info.token_symbol || ""),
    is_honeypot,
    buy_tax,
    sell_tax,
    is_mintable,
    is_proxy,
    is_open_source,
    owner_change_balance,
    verdict,
    risk_score,
    red_flags,
  };
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Payment-Authorization, Accept",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Payment-Receipt",
};

function b64urlEncode(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlEncodeJson(obj) {
  return b64urlEncode(new TextEncoder().encode(JSON.stringify(obj)));
}

function b64urlDecodeJson(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function hmacSha256B64Url(secret, input) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(input));
  return b64urlEncode(new Uint8Array(sig));
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function jsonResp(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extraHeaders },
  });
}

function textResp(text, status = 200, contentType = "text/plain; charset=utf-8") {
  return new Response(text, {
    status,
    headers: { "Content-Type": contentType, ...CORS_HEADERS },
  });
}

async function buildChallenge(env, routeCfg, currency) {
  const realm = env.MPP_REALM || DEFAULT_REALM;
  const recipient = env.PAY_TO_ADDRESS || DEFAULT_PAY_TO;
  const secret = env.MPP_SECRET_KEY || "dev-fallback-secret-must-be-at-least-32-bytes";
  const expires = new Date(Date.now() + 5 * 60 * 1000).toISOString();
  const reqObj = {
    amount: routeCfg.amountRaw,
    currency,
    recipient,
    methodDetails: { chainId: TEMPO_CHAIN_ID },
  };
  const requestB64 = b64urlEncodeJson(reqObj);
  const idInput = `${realm}|tempo|charge|${requestB64}|${expires}||`;
  const id = await hmacSha256B64Url(secret, idInput);
  const header = `Payment id="${id}", realm="${realm}", method="tempo", intent="charge", expires="${expires}", request="${requestB64}"`;
  return { id, realm, expires, requestB64, reqObj, header };
}

async function tempoRpc(method, params) {
  const res = await fetch(TEMPO_RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await res.json();
  if (data.error) throw new Error(`Tempo RPC ${method} error: ${data.error.message || JSON.stringify(data.error)}`);
  return data.result;
}

async function claimReplayKey(env, key) {
  if (!env.MPPX_STORE) return true;
  const id = env.MPPX_STORE.idFromName("replay-v1");
  const stub = env.MPPX_STORE.get(id);
  const r = await stub.fetch("https://mppx-store/claim", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key }),
  });
  return r.status === 200;
}

async function verifyTempoPayment(request, env, routeCfg) {
  const auth = request.headers.get("Payment-Authorization") || request.headers.get("Authorization") || "";
  if (!auth.startsWith("Payment ")) return { ok: false, reason: "missing_credential" };

  let cred;
  try {
    cred = b64urlDecodeJson(auth.slice("Payment ".length).trim());
  } catch {
    return { ok: false, reason: "malformed_credential" };
  }

  const ch = cred?.challenge;
  const payload = cred?.payload;
  if (!ch || !payload) return { ok: false, reason: "invalid_credential_structure" };

  const realm = env.MPP_REALM || DEFAULT_REALM;
  const recipient = (env.PAY_TO_ADDRESS || DEFAULT_PAY_TO).toLowerCase();
  const secret = env.MPP_SECRET_KEY || "dev-fallback-secret-must-be-at-least-32-bytes";

  if (ch.realm !== realm || ch.method !== "tempo" || ch.intent !== "charge") {
    return { ok: false, reason: "challenge_mismatch" };
  }
  if (ch.expires && Date.parse(ch.expires) < Date.now()) {
    return { ok: false, reason: "challenge_expired" };
  }

  const reqObj = typeof ch.request === "string" ? b64urlDecodeJson(ch.request) : ch.request;
  const requestB64 = typeof ch.request === "string" ? ch.request : b64urlEncodeJson(ch.request);
  const expectedId = await hmacSha256B64Url(
    secret,
    `${ch.realm}|${ch.method}|${ch.intent}|${requestB64}|${ch.expires || ""}|${ch.digest || ""}|${ch.opaque || ""}`
  );
  if (!constantTimeEqual(ch.id, expectedId)) {
    return { ok: false, reason: "invalid_challenge_hmac" };
  }

  const currency = String(reqObj?.currency || "").toLowerCase();
  if (!ALLOWED_CURRENCIES.has(currency)) return { ok: false, reason: "unsupported_currency" };
  if (String(reqObj?.recipient || "").toLowerCase() !== recipient) return { ok: false, reason: "wrong_recipient" };
  if (BigInt(reqObj?.amount || "0") < BigInt(routeCfg.amountRaw)) return { ok: false, reason: "insufficient_amount" };

  // Settle or verify on Tempo mainnet (chain 4217)
  let txHash = null;
  if (payload.type === "transaction" && typeof payload.signature === "string") {
    txHash = await tempoRpc("eth_sendRawTransaction", [payload.signature]);
  } else if (payload.type === "hash" && typeof payload.hash === "string") {
    txHash = payload.hash;
  } else {
    return { ok: false, reason: "unsupported_payload_type" };
  }

  // Atomic replay claim before accepting
  const claimed = await claimReplayKey(env, `tx:${txHash.toLowerCase()}`);
  if (!claimed) return { ok: false, reason: "credential_replayed" };

  // Poll receipt briefly (Tempo has ~500ms preconfirmation)
  let receipt = null;
  for (let i = 0; i < 12; i++) {
    receipt = await tempoRpc("eth_getTransactionReceipt", [txHash]);
    if (receipt) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!receipt || receipt.status !== "0x1") {
    return { ok: false, reason: "tx_not_confirmed_or_reverted" };
  }

  // Verify ERC-20 Transfer(from, to=recipient, value >= amount) on currency contract
  const targetTopicTo = "0x" + recipient.slice(2).padStart(64, "0");
  const matchedLog = (receipt.logs || []).find((log) => {
    if (String(log.address || "").toLowerCase() !== currency) return false;
    if (!log.topics || log.topics.length < 3) return false;
    if (log.topics[0].toLowerCase() !== ERC20_TRANSFER_TOPIC) return false;
    if (log.topics[2].toLowerCase() !== targetTopicTo) return false;
    try {
      return BigInt(log.data || "0x0") >= BigInt(routeCfg.amountRaw);
    } catch {
      return false;
    }
  });
  if (!matchedLog) return { ok: false, reason: "transfer_log_not_found" };

  const receiptHeader = b64urlEncodeJson({
    status: "success",
    method: "tempo",
    timestamp: new Date().toISOString(),
    reference: txHash,
  });
  return { ok: true, txHash, receiptHeader };
}

function buildOpenApi(origin, currency) {
  const mppProto = (amount) => ({
    price: { mode: "fixed", currency: "USD", amount },
    protocols: [{ mpp: { method: "tempo", intent: "charge", currency } }],
  });

  return {
    openapi: "3.1.0",
    info: {
      title: "SkillShield MPP Security API",
      version: "1.1.0",
      description:
        "Deterministic AI Agent & MCP static security firewall (SKILL.md / .mcp.json), pre-sign EVM transaction drainer guard, ERC-20 wallet approval scanner, SSRF-safe web-to-Markdown prompt-injection extractor, and EVM token honeypot/risk auditor billed per request over Machine Payments Protocol (MPP) on Tempo mainnet.",
      contact: {
        name: "Axionaut Lab",
        url: "https://axionaut.github.io/GoldRush/skillshield/",
      },
      "x-guidance":
        "Call GET /health for free runtime diagnostics. All /v1/* endpoints require MPP Tempo mainnet payment (USDC.e or OUSD, chainId 4217). Send unpaid requests first to receive the 402 WWW-Authenticate Payment challenge, then retry with Payment-Authorization or Authorization: Payment <credential>.",
    },
    servers: [{ url: origin }],
    paths: {
      "/v1/scan-skill": {
        post: {
          operationId: "scanSkillSecurity",
          summary: "Static security firewall for AI Agent skills (SKILL.md) and MCP configs (.mcp.json)",
          "x-payment-info": mppProto("0.003"),
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["content"],
                  properties: {
                    content: { type: "string", description: "Raw SKILL.md, .mcp.json, or agent manifest text to scan" },
                    filename: { type: "string", description: "Optional filename hint (e.g. SKILL.md or .mcp.json)" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Deterministic security audit verdict and severity-ranked findings",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      verdict: { type: "string", enum: ["PASS", "WARN", "BLOCK"] },
                      risk_score: { type: "number" },
                      findings: { type: "array", items: { type: "object" } },
                    },
                  },
                },
              },
            },
            "402": { description: "Payment Required (MPP Tempo challenge in WWW-Authenticate header)" },
          },
        },
      },
      "/v1/tx-sign-guard": {
        post: {
          operationId: "guardEvmTransaction",
          summary: "Pre-sign EVM transaction & drainer firewall (unlimited approve, setApprovalForAll, Permit2)",
          "x-payment-info": mppProto("0.005"),
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["to"],
                  properties: {
                    chain_id: { type: "integer", default: 8453, description: "EVM chain ID (1=Ethereum, 8453=Base, 42161=Arbitrum)" },
                    from: { type: "string", description: "Sender wallet address (0x...)" },
                    to: { type: "string", description: "Target contract or recipient address (0x...)" },
                    data: { type: "string", description: "Hex-encoded calldata (0x...)" },
                    value: { type: "string", description: "Native ETH value in wei or hex" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Pre-sign transaction security verdict, decoded method, and risk findings",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      verdict: { type: "string", enum: ["PASS", "WARN", "BLOCK"] },
                      risk_score: { type: "number" },
                      findings: { type: "array", items: { type: "object" } },
                    },
                  },
                },
              },
            },
            "402": { description: "Payment Required (MPP Tempo challenge in WWW-Authenticate header)" },
          },
        },
      },
      "/v1/wallet-approvals": {
        get: {
          operationId: "checkWalletApprovals",
          summary: "Scan ERC-20 token approvals and unlimited allowance risks for an EVM wallet address",
          "x-payment-info": mppProto("0.004"),
          parameters: [
            { name: "address", in: "query", required: true, schema: { type: "string" }, description: "EVM wallet address (0x...)" },
            { name: "chain_id", in: "query", required: false, schema: { type: "integer", default: 8453 }, description: "EVM chain ID" },
          ],
          responses: {
            "200": {
              description: "Wallet token approval audit and risk summary",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      address: { type: "string" },
                      verdict: { type: "string", enum: ["PASS", "WARN", "BLOCK"] },
                      approvals: { type: "array", items: { type: "object" } },
                    },
                  },
                },
              },
            },
            "402": { description: "Payment Required (MPP Tempo challenge in WWW-Authenticate header)" },
          },
        },
      },
      "/v1/safe-extract": {
        post: {
          operationId: "safeExtractWebMarkdown",
          summary: "SSRF-safe web page to clean Markdown extractor with prompt-injection & exfiltration scan",
          "x-payment-info": mppProto("0.002"),
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["url"],
                  properties: {
                    url: { type: "string", format: "uri", description: "Public http(s) URL to fetch and sanitize" },
                    max_chars: { type: "integer", default: 12000, minimum: 200, maximum: 50000, description: "Maximum extracted Markdown character length" },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Sanitized page Markdown and prompt-injection security scan result",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      url: { type: "string" },
                      status: { type: "integer" },
                      title: { type: "string" },
                      markdown: { type: "string" },
                      char_count: { type: "integer" },
                      threats_detected: { type: "integer" },
                      verdict: { type: "string" },
                      risk_score: { type: "number" },
                      findings: { type: "array", items: { type: "object" } },
                    },
                  },
                },
              },
            },
            "402": { description: "Payment Required (MPP Tempo challenge in WWW-Authenticate header)" },
          },
        },
      },
      "/v1/token-risk": {
        get: {
          operationId: "auditTokenRisk",
          summary: "Deterministic EVM token honeypot, buy/sell tax, mintability, proxy, and owner-risk audit via GoPlus",
          "x-payment-info": mppProto("0.003"),
          parameters: [
            { name: "address", in: "query", required: true, schema: { type: "string" }, description: "ERC-20 token contract address (0x...)" },
            {
              name: "chain_id",
              in: "query",
              required: false,
              schema: { type: "integer", default: 8453, enum: [1, 8453, 42161, 137, 56, 10] },
              description: "EVM chain ID (1=Ethereum, 8453=Base, 42161=Arbitrum, 137=Polygon, 56=BSC, 10=Optimism)",
            },
          ],
          responses: {
            "200": {
              description: "Normalized deterministic EVM token security audit",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      chain_id: { type: "integer" },
                      address: { type: "string" },
                      token_name: { type: "string" },
                      token_symbol: { type: "string" },
                      is_honeypot: { type: "boolean" },
                      buy_tax: { type: "number" },
                      sell_tax: { type: "number" },
                      is_mintable: { type: "boolean" },
                      is_proxy: { type: "boolean" },
                      is_open_source: { type: "boolean" },
                      owner_change_balance: { type: "boolean" },
                      verdict: { type: "string", enum: ["PASS", "WARN", "BLOCK"] },
                      risk_score: { type: "number" },
                      red_flags: { type: "array", items: { type: "string" } },
                    },
                  },
                },
              },
            },
            "402": { description: "Payment Required (MPP Tempo challenge in WWW-Authenticate header)" },
          },
        },
      },
    },
  };
}

// SQLite-backed Durable Object for atomic MPP replay protection
export class MppxStore {
  constructor(state) {
    this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS claims (k TEXT PRIMARY KEY, ts INTEGER NOT NULL)");
  }

  async fetch(request) {
    const { key } = await request.json();
    const existing = this.sql.exec("SELECT k FROM claims WHERE k = ?", key).toArray();
    if (existing.length > 0) return new Response("replayed", { status: 409 });
    this.sql.exec("INSERT INTO claims (k, ts) VALUES (?, ?)", key, Date.now());
    return new Response("claimed", { status: 200 });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = `https://${env.MPP_REALM || url.host}`;
    const currency = env.TEMPO_CURRENCY || TEMPO_USDC_E;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === "GET" && (url.pathname === "/favicon.ico" || url.pathname === "/favicon.svg")) {
      const svg =
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#090d18"/><path d="M32 10L52 20V35C52 46 43 53 32 56C21 53 12 46 12 35V20L32 10Z" fill="#fbbf24"/><path d="M24 33L30 39L42 26" stroke="#090d18" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
      return new Response(svg, {
        status: 200,
        headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400", ...CORS_HEADERS },
      });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResp({
        service: "skillshield-mpp-api",
        status: "ok",
        protocol: "mpp",
        method: "tempo",
        intent: "charge",
        chain_id: TEMPO_CHAIN_ID,
        currency,
        recipient: env.PAY_TO_ADDRESS || DEFAULT_PAY_TO,
        replay_store: env.MPPX_STORE ? "durable_object_sqlite" : "none",
        secret_configured: Boolean(env.MPP_SECRET_KEY),
        endpoints: Object.entries(ROUTES).map(([k, v]) => ({ route: k, price_usd: v.priceUsd, description: v.description })),
      });
    }

    if (request.method === "GET" && url.pathname === "/") {
      return jsonResp({
        name: "SkillShield MPP Security API",
        protocol: "MPP (Machine Payments Protocol) — Tempo Mainnet (chainId 4217)",
        openapi: `${origin}/openapi.json`,
        llms: `${origin}/llms.txt`,
        health: `${origin}/health`,
        endpoints: Object.entries(ROUTES).map(([k, v]) => ({ route: k, price_usd: v.priceUsd, description: v.description })),
      });
    }

    if (request.method === "GET" && url.pathname === "/llms.txt") {
      return textResp(
        `# SkillShield MPP Security API\n\n` +
          `Pay-per-call AI Agent & Web3 security firewall billed via Machine Payments Protocol (MPP) on Tempo mainnet (chainId 4217, USDC.e / OUSD).\n\n` +
          `## Discovery\n- OpenAPI 3.1: ${origin}/openapi.json\n- Health: ${origin}/health\n\n` +
          `## Paid Endpoints\n` +
          `- POST ${origin}/v1/scan-skill ($0.003) — Static firewall for SKILL.md & .mcp.json\n` +
          `- POST ${origin}/v1/tx-sign-guard ($0.005) — Pre-sign EVM transaction & drainer firewall\n` +
          `- GET ${origin}/v1/wallet-approvals?address=0x... ($0.004) — ERC-20 wallet approval scanner\n` +
          `- POST ${origin}/v1/safe-extract ($0.002) — SSRF-safe web-to-Markdown extractor + prompt-injection scan\n` +
          `- GET ${origin}/v1/token-risk?address=0x...&chain_id=8453 ($0.003) — EVM token honeypot, tax & owner-risk audit\n`
      );
    }

    if (request.method === "GET" && url.pathname === "/openapi.json") {
      return jsonResp(buildOpenApi(origin, currency));
    }

    const routeKey = `${request.method} ${url.pathname}`;
    const routeCfg = ROUTES[routeKey];
    if (!routeCfg) {
      return jsonResp({ error: "Not found", openapi: `${origin}/openapi.json` }, 404);
    }

    // Payment verification runs BEFORE input validation so discovery probes always receive 402
    const payCheck = await verifyTempoPayment(request, env, routeCfg);
    if (!payCheck.ok) {
      const challenge = await buildChallenge(env, routeCfg, currency);
      return jsonResp(
        {
          error: "Payment Required",
          reason: payCheck.reason,
          protocol: "mpp",
          method: "tempo",
          intent: "charge",
          price_usd: routeCfg.priceUsd,
          amount_raw: routeCfg.amountRaw,
          currency,
          chain_id: TEMPO_CHAIN_ID,
          recipient: env.PAY_TO_ADDRESS || DEFAULT_PAY_TO,
        },
        402,
        { "WWW-Authenticate": challenge.header }
      );
    }

    const receiptHeaders = { "Payment-Receipt": payCheck.receiptHeader };

    // Paid route execution
    if (routeKey === "POST /v1/scan-skill") {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return jsonResp({ error: "Invalid JSON body" }, 400, receiptHeaders);
      }
      if (!body.content || typeof body.content !== "string") {
        return jsonResp({ error: "Missing required string field: content" }, 400, receiptHeaders);
      }
      const result = await scanSkillMarkdown(body.content, { sourceName: body.filename || "SKILL.md" });
      return jsonResp(result, 200, receiptHeaders);
    }

    if (routeKey === "POST /v1/safe-extract") {
      let body = {};
      try {
        body = await request.json();
      } catch {
        return jsonResp({ error: "Invalid JSON body" }, 400, receiptHeaders);
      }

      const urlCheck = validateSafePublicUrl(body.url);
      if (!urlCheck.ok) {
        return jsonResp({ error: urlCheck.error }, 400, receiptHeaders);
      }

      const rawMax = Number(body.max_chars ?? 12000);
      const maxChars = Number.isFinite(rawMax) ? Math.min(50000, Math.max(200, Math.floor(rawMax))) : 12000;

      let upstream;
      try {
        upstream = await fetch(urlCheck.url, {
          method: "GET",
          redirect: "follow",
          signal: AbortSignal.timeout(8000),
          headers: {
            "User-Agent": "SkillShield-SafeExtract/1.0",
            Accept: "text/html, text/plain, text/markdown, application/xhtml+xml;q=0.9, */*;q=0.1",
          },
        });
      } catch (err) {
        return jsonResp({ error: `Upstream fetch failed: ${err?.message || String(err)}` }, 502, receiptHeaders);
      }

      if (upstream.url) {
        const finalCheck = validateSafePublicUrl(upstream.url);
        if (!finalCheck.ok) {
          return jsonResp({ error: `Redirect blocked: ${finalCheck.error}` }, 400, receiptHeaders);
        }
      }

      const rawText = await upstream.text();
      const { title, markdown } = htmlToCleanMarkdown(rawText, maxChars);
      const scan = await scanSkillMarkdown(markdown, { sourceName: upstream.url || urlCheck.url });
      const findings = Array.isArray(scan?.findings) ? scan.findings : [];

      return jsonResp(
        {
          url: upstream.url || urlCheck.url,
          status: upstream.status,
          title,
          markdown,
          char_count: markdown.length,
          threats_detected: findings.length,
          verdict: scan?.verdict || "SAFE",
          risk_score: scan?.risk_score ?? 0,
          findings,
        },
        200,
        receiptHeaders
      );
    }

    if (routeKey === "GET /v1/token-risk") {
      const rawAddr = (url.searchParams.get("address") || "").trim();
      if (!/^0x[a-fA-F0-9]{40}$/.test(rawAddr)) {
        return jsonResp({ error: "Missing or invalid required query param: address (expected 0x + 40 hex chars)" }, 400, receiptHeaders);
      }
      const chainId = Number(url.searchParams.get("chain_id") || "8453");
      if (!Number.isInteger(chainId) || !SUPPORTED_TOKEN_RISK_CHAINS.has(chainId)) {
        return jsonResp(
          { error: "Unsupported chain_id. Supported chains: 1, 8453, 42161, 137, 56, 10" },
          400,
          receiptHeaders
        );
      }

      const addrLower = rawAddr.toLowerCase();
      const goplusUrl = `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${addrLower}`;
      let gpRes;
      try {
        gpRes = await fetch(goplusUrl, {
          method: "GET",
          signal: AbortSignal.timeout(8000),
          headers: { Accept: "application/json", "User-Agent": "SkillShield-TokenRisk/1.0" },
        });
      } catch (err) {
        return jsonResp({ error: `GoPlus API fetch failed: ${err?.message || String(err)}` }, 502, receiptHeaders);
      }

      if (!gpRes.ok) {
        return jsonResp({ error: `GoPlus API returned HTTP ${gpRes.status}` }, 502, receiptHeaders);
      }

      let gpData;
      try {
        gpData = await gpRes.json();
      } catch {
        return jsonResp({ error: "Invalid JSON from GoPlus API" }, 502, receiptHeaders);
      }

      const info = gpData?.result?.[addrLower];
      if (!info || typeof info !== "object") {
        return jsonResp(
          { error: "Token not found in GoPlus Security registry for this chain", chain_id: chainId, address: addrLower },
          404,
          receiptHeaders
        );
      }

      return jsonResp(normalizeGoPlusTokenRisk(chainId, addrLower, info), 200, receiptHeaders);
    }

    const txRoutes = createTxGuardRoutes();
    if (routeKey === "POST /v1/tx-sign-guard") {
      const res = await txRoutes.handleTxSignGuard(request);
      const data = await res.json();
      return jsonResp(data, res.status, receiptHeaders);
    }

    if (routeKey === "GET /v1/wallet-approvals") {
      const res = await txRoutes.handleWalletApprovals(request);
      const data = await res.json();
      return jsonResp(data, res.status, receiptHeaders);
    }

    return jsonResp({ error: "Not found" }, 404);
  },
};
