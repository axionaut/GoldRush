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
    priceUsd: "0.02",
    amountRaw: "20000",
    description: "Deterministic static security firewall for SKILL.md, .mcp.json, and agent manifests",
  },
  "POST /v1/tx-sign-guard": {
    priceUsd: "0.03",
    amountRaw: "30000",
    description: "Pre-sign EVM transaction & drainer firewall (unlimited approve, setApprovalForAll, Permit2)",
  },
  "GET /v1/wallet-approvals": {
    priceUsd: "0.02",
    amountRaw: "20000",
    description: "ERC-20 token approval & allowance risk scanner for any EVM wallet address",
  },
};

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
      version: "1.0.0",
      description:
        "Deterministic AI Agent & MCP static security firewall (SKILL.md / .mcp.json), pre-sign EVM transaction drainer guard, and ERC-20 wallet approval scanner billed per request over Machine Payments Protocol (MPP) on Tempo mainnet.",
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
          "x-payment-info": mppProto("0.02"),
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
          "x-payment-info": mppProto("0.03"),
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
          "x-payment-info": mppProto("0.02"),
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
          `- POST ${origin}/v1/scan-skill ($0.02) — Static firewall for SKILL.md & .mcp.json\n` +
          `- POST ${origin}/v1/tx-sign-guard ($0.03) — Pre-sign EVM transaction & drainer firewall\n` +
          `- GET ${origin}/v1/wallet-approvals?address=0x... ($0.02) — ERC-20 wallet approval scanner\n`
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
      const result = scanSkillMarkdown(body.content, body.filename || "SKILL.md");
      return jsonResp(result, 200, receiptHeaders);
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
