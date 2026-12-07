/**
 * SkillShield MPP (Machine Payments Protocol / Tempo) Security API
 *
 * Cloudflare Workers + Node 20+ Web API server exposing deterministic AI-agent
 * security firewalls behind Tempo mainnet (chain 4217) MPP `charge` micropayments:
 *
 * - GET  /health               (Free)   Health & configuration diagnostics
 * - GET  /                     (Free)   Human + machine service discovery document
 * - GET  /llms.txt             (Free)   Agent-readable integration guide
 * - GET  /openapi.json         (Free)   OpenAPI 3.1.0 + x-payment-info discovery spec
 * - POST /v1/scan-skill        ($0.02)  Deterministic SKILL.md / prompt-injection firewall
 * - POST /v1/tx-sign-guard     ($0.03)  Pre-sign EVM calldata, Permit2 & EIP-7702 guard
 * - GET  /v1/wallet-approvals  ($0.02)  ERC-20 & Permit2 wallet approval exposure audit
 */

import { Mppx, Store } from "mppx/server/core";
import { charge as tempoCharge } from "mppx/tempo/server";
import { scanSkillMarkdown } from "../x402-api/skill_shield.mjs";
import { createTxGuardRoutes } from "../x402-api/tx_guard.mjs";

export const SERVICE_NAME = "SkillShield MPP Security API";
export const SERVICE_VERSION = "1.0.0";
export const DEFAULT_RECIPIENT = "0x57c566173084465f10EeBcf89834D38cF42F8731";
export const TEMPO_CHAIN_ID = 4217;
export const TEMPO_RPC_URL = "https://rpc.tempo.xyz";
export const TEMPO_USDC_E = "0x20C000000000000000000000b9537d11c60E8b50";
export const TEMPO_PATH_USD = "0x20c0000000000000000000000000000000000000";

export const PRICES_USD = {
  scanSkill: "0.02",
  txSignGuard: "0.03",
  walletApprovals: "0.02",
};

const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const MAX_BODY_BYTES = 256 * 1024;
const textDecoder = new TextDecoder();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, Payment-Authorization",
  "Access-Control-Expose-Headers":
    "WWW-Authenticate, Payment-Receipt, X-SkillShield-Engine",
};

/**
 * SQLite-backed Durable Object class for atomic MPP charge replay protection
 * across all Cloudflare Worker isolates.
 *
 * Bind in wrangler.toml as:
 *   [[durable_objects.bindings]]
 *   name = "MPPX_STORE"
 *   class_name = "MppxStore"
 *
 *   [[migrations]]
 *   tag = "v1"
 *   new_sqlite_classes = ["MppxStore"]
 */
export class MppxStore extends Store.DurableObjectStore {}

const fallbackMemoryStore = Store.memory();

function roundTo(value, decimals = 2) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

async function fetchJsonWithTimeout(fetchFn, url, options = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, {
      ...options,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const txGuard = createTxGuardRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
});

function withCorsHeaders(response) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function textResponse(body, status = 200, contentType = "text/plain; charset=utf-8") {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=300",
      ...CORS_HEADERS,
    },
  });
}

async function readBodyBounded(request, maxBytes = MAX_BODY_BYTES) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        const err = new Error(`Request body exceeds ${maxBytes} bytes.`);
        err.status = 413;
        throw err;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return textDecoder.decode(merged);
}

async function parseJsonOrTextBody(request) {
  const rawText = await readBodyBounded(request);
  const contentType = String(request.headers.get("content-type") || "").toLowerCase();
  const trimmed = rawText.trim();
  if (contentType.includes("application/json") || trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      return { isJson: true, body: JSON.parse(rawText), rawText };
    } catch {
      return { isJson: false, body: null, rawText, parseError: "Invalid JSON body." };
    }
  }
  return { isJson: false, body: null, rawText };
}

function resolveStore(env = {}) {
  if (env.MPPX_STORE) {
    return {
      mode: "durable_object",
      store: Store.durableObject(env.MPPX_STORE, { replayShards: 16 }),
    };
  }
  if (env.MPPX_DB) {
    return {
      mode: "d1",
      store: Store.d1(env.MPPX_DB),
    };
  }
  return {
    mode: "memory",
    store: fallbackMemoryStore,
  };
}

function resolveConfig(request, env = {}) {
  const url = new URL(request.url);
  const realm = String(env.MPP_REALM || url.host || "skillshield-mpp-api.workers.dev").trim();
  const recipient = String(env.PAY_TO_ADDRESS || DEFAULT_RECIPIENT).trim();
  const currency = env.TEMPO_CURRENCY ? String(env.TEMPO_CURRENCY).trim() : null;
  const secretKey = String(env.MPP_SECRET_KEY || "").trim();
  const contactEmail = String(env.CONTACT_EMAIL || "").trim();
  const origin = `${url.protocol}//${realm}`;
  const { mode: replayStoreMode, store } = resolveStore(env);

  return {
    url,
    realm,
    origin,
    recipient,
    currency,
    displayCurrency: currency || TEMPO_USDC_E,
    secretKey,
    contactEmail,
    replayStoreMode,
    store,
  };
}

function createMppxInstance(cfg) {
  const chargeOpts = {
    recipient: cfg.recipient,
    store: cfg.store,
  };
  if (cfg.currency) {
    chargeOpts.currency = cfg.currency;
  }

  return Mppx.create({
    realm: cfg.realm,
    secretKey: cfg.secretKey || undefined,
    methods: [tempoCharge(chargeOpts)],
  });
}

export function buildOpenApiDocument(cfg) {
  const currencyAddr = cfg.displayCurrency;
  const info = {
    title: SERVICE_NAME,
    version: SERVICE_VERSION,
    description:
      "Deterministic pre-execution security firewall for AI agents: scan untrusted SKILL.md/prompts for injection & Unicode stealth, guard EVM transactions against drainer approvals/Permit2/EIP-7702 before signing, and audit active ERC-20 wallet allowances. Paid per call via MPP (Tempo mainnet).",
    "x-guidance":
      "Call POST /v1/scan-skill ($0.02) before ingesting any untrusted SKILL.md, markdown, or external prompt to detect prompt injection, invisible Unicode smuggling, and shell droppers and receive sanitized_text. Call POST /v1/tx-sign-guard ($0.03) before signing any EVM transaction to decode calldata (approve, permit, setApprovalForAll, Permit2, proxy upgrades, EIP-7702) and check target/spender contracts via GoPlus. Call GET /v1/wallet-approvals ($0.02) with ?address=0x...&chain=base to audit existing ERC-20 and Permit2 token allowances. Unpaid calls return HTTP 402 with WWW-Authenticate: Payment headers for Tempo mainnet (chain 4217).",
  };
  if (cfg.contactEmail) {
    info.contact = { email: cfg.contactEmail };
  }

  return {
    openapi: "3.1.0",
    info,
    servers: [{ url: cfg.origin }],
    paths: {
      "/health": {
        get: {
          operationId: "getHealth",
          summary: "Service health & MPP runtime diagnostics (free)",
          tags: ["System"],
          responses: {
            "200": {
              description: "Healthy service status",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      status: { type: "string" },
                      service: { type: "string" },
                      version: { type: "string" },
                      protocol: { type: "string" },
                      chain_id: { type: "integer" },
                      replay_store: { type: "string" },
                    },
                    required: ["status", "service", "protocol", "chain_id"],
                  },
                },
              },
            },
          },
        },
      },
      "/v1/scan-skill": {
        post: {
          operationId: "scanSkill",
          summary: "Scan untrusted SKILL.md or prompt text for injection & droppers ($0.02)",
          description:
            "Deterministic zero-LLM static security firewall. Detects invisible Unicode stealth (Trojan Source / tag block smuggling), prompt-override directives, role-delimiter spoofing, hidden HTML/CSS instructions, pipe-to-shell droppers, reverse shells, and OAST exfil webhooks; returns verdict, risk_score, findings, and sanitized_text.",
          tags: ["Security", "Prompt Firewall"],
          "x-payment-info": {
            price: {
              mode: "fixed",
              currency: "USD",
              amount: "0.020000",
            },
            protocols: [
              {
                mpp: {
                  method: "tempo",
                  intent: "charge",
                  currency: currencyAddr,
                },
              },
            ],
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    text: {
                      type: "string",
                      minLength: 1,
                      description: "Untrusted SKILL.md, markdown, or prompt text to audit.",
                    },
                    source_name: {
                      type: "string",
                      description: "Optional source label (e.g. filename or URL).",
                    },
                  },
                  required: ["text"],
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Security scan report and sanitized markdown",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      scan_type: { type: "string" },
                      source_name: { type: "string" },
                      verdict: { type: "string", enum: ["SAFE", "CAUTION", "DANGEROUS", "CRITICAL"] },
                      risk_score: { type: "integer", minimum: 0, maximum: 100 },
                      safe_to_ingest: { type: "boolean" },
                      finding_count: { type: "integer" },
                      findings: { type: "array", items: { type: "object" } },
                      extracted_urls: { type: "array", items: { type: "string" } },
                      sha256_input: { type: "string" },
                      sanitized_text: { type: "string" },
                    },
                    required: ["verdict", "risk_score", "safe_to_ingest", "findings", "sanitized_text"],
                  },
                },
              },
            },
            "402": { description: "Payment Required" },
          },
        },
      },
      "/v1/tx-sign-guard": {
        post: {
          operationId: "txSignGuard",
          summary: "Pre-sign EVM calldata, Permit2 & EIP-7702 drainer guard ($0.03)",
          description:
            "Decodes ERC-20 approve/permit/setApprovalForAll, Permit2, proxy upgrades, ownership transfers, multicall batches, and EIP-7702 authorization_list delegations, flags unlimited drain risks, and runs live GoPlus address security checks on target and spender contracts.",
          tags: ["Security", "EVM Firewall"],
          "x-payment-info": {
            price: {
              mode: "fixed",
              currency: "USD",
              amount: "0.030000",
            },
            protocols: [
              {
                mpp: {
                  method: "tempo",
                  intent: "charge",
                  currency: currencyAddr,
                },
              },
            ],
          },
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    to: {
                      type: "string",
                      description: "Target EVM contract or recipient address (0x...).",
                    },
                    data: {
                      type: "string",
                      description: "Hex calldata payload (0x...). Defaults to 0x.",
                    },
                    value: {
                      type: "string",
                      description: "Optional native value in wei.",
                    },
                    chain: {
                      type: "string",
                      enum: ["base", "ethereum", "arbitrum", "optimism", "polygon", "bsc", "avalanche"],
                      default: "base",
                      description: "Target EVM chain.",
                    },
                    from: {
                      type: "string",
                      description: "Optional signer EOA address (0x...).",
                    },
                    authorization_list: {
                      type: "array",
                      items: { type: "object" },
                      description: "Optional EIP-7702 authorization tuples.",
                    },
                  },
                  required: ["to"],
                },
              },
            },
          },
          responses: {
            "200": {
              description: "Pre-sign transaction security verdict and decoded risk report",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      engine: { type: "string" },
                      source_mode: { type: "string" },
                      verdict: { type: "string", enum: ["ALLOW", "WARN", "BLOCK"] },
                      risk_score: { type: "integer", minimum: 0, maximum: 100 },
                      chain: { type: "string" },
                      chain_id: { type: "integer" },
                      to: { type: "string" },
                      decoded_action: { type: "string" },
                      flags: { type: "array", items: { type: "object" } },
                      address_security: { type: "object" },
                      human_summary: { type: "string" },
                    },
                    required: ["verdict", "risk_score", "decoded_action", "flags", "human_summary"],
                  },
                },
              },
            },
            "402": { description: "Payment Required" },
          },
        },
      },
      "/v1/wallet-approvals": {
        get: {
          operationId: "getWalletApprovals",
          summary: "Audit active ERC-20 & Permit2 token approvals for an EVM wallet ($0.02)",
          description:
            "Audits active ERC-20 and Permit2 token allowances for an EVM wallet using GoPlus Token Approval Security with Base RPC Permit2 fallback, surfacing unlimited approvals and malicious spenders.",
          tags: ["Security", "Wallet Audit"],
          "x-payment-info": {
            price: {
              mode: "fixed",
              currency: "USD",
              amount: "0.020000",
            },
            protocols: [
              {
                mpp: {
                  method: "tempo",
                  intent: "charge",
                  currency: currencyAddr,
                },
              },
            ],
          },
          parameters: [
            {
              name: "address",
              in: "query",
              required: true,
              description: "0x-prefixed 40-hex-character EVM wallet address to inspect.",
              schema: {
                type: "string",
                pattern: "^0x[0-9a-fA-F]{40}$",
              },
              example: DEFAULT_RECIPIENT,
            },
            {
              name: "chain",
              in: "query",
              required: false,
              description: "Target EVM chain (default: base).",
              schema: {
                type: "string",
                enum: ["base", "ethereum", "arbitrum", "optimism", "polygon", "bsc", "avalanche"],
                default: "base",
              },
            },
          ],
          responses: {
            "200": {
              description: "Wallet token approval exposure report",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      engine: { type: "string" },
                      source_mode: { type: "string" },
                      address: { type: "string" },
                      chain: { type: "string" },
                      chain_id: { type: "integer" },
                      verdict: { type: "string", enum: ["ALLOW", "WARN", "BLOCK"] },
                      risk_score: { type: "integer", minimum: 0, maximum: 100 },
                      total_approvals: { type: "integer" },
                      unlimited_approvals: { type: "integer" },
                      malicious_spenders: { type: "integer" },
                      approvals: { type: "array", items: { type: "object" } },
                    },
                    required: ["verdict", "risk_score", "total_approvals", "approvals"],
                  },
                },
              },
            },
            "402": { description: "Payment Required" },
          },
        },
      },
    },
  };
}

export function buildLlmsTxt(cfg) {
  return [
    `# ${SERVICE_NAME}`,
    "",
    "> Deterministic AI-agent security firewall paid per call via MPP (Machine Payments Protocol) on Tempo mainnet (chain 4217).",
    "",
    `Origin: ${cfg.origin}`,
    `OpenAPI: ${cfg.origin}/openapi.json`,
    `Health: ${cfg.origin}/health`,
    `Payment Protocol: MPP (method=tempo, intent=charge, chainId=${TEMPO_CHAIN_ID}, currency=${cfg.displayCurrency})`,
    `Recipient: ${cfg.recipient}`,
    "",
    "## Paid Endpoints",
    "",
    `- POST /v1/scan-skill ($${PRICES_USD.scanSkill} USD): Scan untrusted SKILL.md, markdown, or prompts for prompt injection, invisible Unicode smuggling, and shell droppers; returns verdict, findings, and sanitized_text.`,
    `  Body: {"text": "<markdown>", "source_name": "optional"}`,
    `- POST /v1/tx-sign-guard ($${PRICES_USD.txSignGuard} USD): Pre-sign EVM calldata firewall (ERC-20 approve/permit, setApprovalForAll, Permit2, proxy upgrades, EIP-7702) + GoPlus address security.`,
    `  Body: {"to": "0x...", "data": "0x...", "chain": "base"}`,
    `- GET /v1/wallet-approvals ($${PRICES_USD.walletApprovals} USD): Audit active ERC-20 and Permit2 token allowances for an EVM wallet.`,
    `  Query: ?address=0x...&chain=base`,
    "",
    "## Payment Flow",
    "1. Call any paid route without an Authorization header to receive HTTP 402 with WWW-Authenticate: Payment headers.",
    "2. Sign and submit a Tempo mainnet charge credential via mppx client or Tempo wallet.",
    "3. Retry the request with the Payment Authorization header to receive HTTP 200 + Payment-Receipt.",
    "",
  ].join("\n");
}

export async function handleScanSkillExecution(request) {
  let parsed;
  try {
    parsed = await parseJsonOrTextBody(request);
  } catch (err) {
    return jsonResponse(
      { error: "payload_too_large", message: err.message },
      err.status || 413
    );
  }

  if (parsed.parseError) {
    return jsonResponse({ error: "invalid_json", message: parsed.parseError }, 400);
  }

  let text = "";
  let sourceName = "untrusted_input";
  if (parsed.isJson && parsed.body && typeof parsed.body === "object") {
    text = String(parsed.body.text ?? parsed.body.content ?? "");
    if (parsed.body.source_name) {
      sourceName = String(parsed.body.source_name).slice(0, 128);
    }
  } else {
    text = String(parsed.rawText || "");
  }

  if (!text.trim()) {
    return jsonResponse(
      {
        error: "invalid_input",
        message: "Provide a JSON body with a non-empty 'text' field (or raw markdown text).",
      },
      400
    );
  }

  const report = await scanSkillMarkdown(text, { sourceName });
  return jsonResponse(report, 200, { "X-SkillShield-Engine": "skill-shield-v1" });
}

export async function handleTxSignGuardExecution(request, fetchFn = globalThis.fetch) {
  let parsed;
  try {
    parsed = await parseJsonOrTextBody(request);
  } catch (err) {
    return jsonResponse(
      { error: "payload_too_large", message: err.message },
      err.status || 413
    );
  }

  const validationErr = txGuard.validateTxSignGuardBody(parsed);
  if (validationErr) {
    return jsonResponse(
      { error: validationErr.error, message: validationErr.message },
      validationErr.status
    );
  }

  const report = await txGuard.executeTxSignGuard(parsed, fetchFn);
  return jsonResponse(report, 200, { "X-SkillShield-Engine": "tx-sign-guard-v1" });
}

export async function handleWalletApprovalsExecution(url, fetchFn = globalThis.fetch) {
  const route = txGuard.TX_GUARD_PAID_ROUTES["/v1/wallet-approvals"];
  const validationErr = route.validateParams(url);
  if (validationErr) {
    return jsonResponse(
      { error: validationErr.error, message: validationErr.message },
      validationErr.status
    );
  }

  const report = await route.fetcher(url, fetchFn);
  return jsonResponse(report, 200, { "X-SkillShield-Engine": "wallet-approvals-v1" });
}

export function createWorker({ fetchFn = globalThis.fetch } = {}) {
  return {
    async fetch(request, env = {}, _ctx) {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      const cfg = resolveConfig(request, env);
      const pathname = cfg.url.pathname.replace(/\/+$/, "") || "/";

      if (request.method === "GET" && pathname === "/health") {
        return jsonResponse({
          status: "ok",
          service: SERVICE_NAME,
          version: SERVICE_VERSION,
          protocol: "mpp",
          method: "tempo",
          intent: "charge",
          chain_id: TEMPO_CHAIN_ID,
          rpc_url: TEMPO_RPC_URL,
          currency: cfg.displayCurrency,
          recipient: cfg.recipient,
          realm: cfg.realm,
          replay_store: cfg.replayStoreMode,
          secret_configured: Boolean(cfg.secretKey && cfg.secretKey.length >= 32),
          endpoints: [
            { method: "GET", path: "/health", price_usd: "0.00" },
            { method: "GET", path: "/", price_usd: "0.00" },
            { method: "GET", path: "/llms.txt", price_usd: "0.00" },
            { method: "GET", path: "/openapi.json", price_usd: "0.00" },
            { method: "POST", path: "/v1/scan-skill", price_usd: PRICES_USD.scanSkill },
            { method: "POST", path: "/v1/tx-sign-guard", price_usd: PRICES_USD.txSignGuard },
            { method: "GET", path: "/v1/wallet-approvals", price_usd: PRICES_USD.walletApprovals },
          ],
        });
      }

      if (request.method === "GET" && pathname === "/openapi.json") {
        return jsonResponse(buildOpenApiDocument(cfg));
      }

      if (request.method === "GET" && pathname === "/llms.txt") {
        return textResponse(buildLlmsTxt(cfg));
      }

      if (request.method === "GET" && pathname === "/") {
        return jsonResponse({
          service: SERVICE_NAME,
          version: SERVICE_VERSION,
          description:
            "Deterministic AI-agent security firewall behind Tempo mainnet (chain 4217) MPP micropayments.",
          discovery: {
            openapi: `${cfg.origin}/openapi.json`,
            llms_txt: `${cfg.origin}/llms.txt`,
            health: `${cfg.origin}/health`,
          },
          payment: {
            protocol: "mpp",
            method: "tempo",
            intent: "charge",
            chain_id: TEMPO_CHAIN_ID,
            currency: cfg.displayCurrency,
            recipient: cfg.recipient,
            realm: cfg.realm,
          },
          endpoints: {
            "POST /v1/scan-skill": {
              price_usd: PRICES_USD.scanSkill,
              description: "Deterministic SKILL.md / prompt-injection & Unicode stealth firewall.",
            },
            "POST /v1/tx-sign-guard": {
              price_usd: PRICES_USD.txSignGuard,
              description: "Pre-sign EVM calldata, Permit2, EIP-7702 & GoPlus drainer guard.",
            },
            "GET /v1/wallet-approvals": {
              price_usd: PRICES_USD.walletApprovals,
              description: "ERC-20 & Permit2 wallet token approval exposure audit.",
            },
          },
        });
      }

      // Paid MPP routes — payment challenge MUST run before body/query validation
      // so unauthenticated discovery probes always receive HTTP 402 + WWW-Authenticate.
      if (request.method === "POST" && pathname === "/v1/scan-skill") {
        const mppx = createMppxInstance(cfg);
        const result = await mppx.charge({
          amount: PRICES_USD.scanSkill,
          description: "SkillShield deterministic SKILL.md & prompt-injection scan",
        })(request);
        if (result.status === 402) return withCorsHeaders(result.challenge);
        const response = await handleScanSkillExecution(request);
        return withCorsHeaders(result.withReceipt(response));
      }

      if (request.method === "POST" && pathname === "/v1/tx-sign-guard") {
        const mppx = createMppxInstance(cfg);
        const result = await mppx.charge({
          amount: PRICES_USD.txSignGuard,
          description: "SkillShield pre-sign EVM calldata, Permit2 & EIP-7702 guard",
        })(request);
        if (result.status === 402) return withCorsHeaders(result.challenge);
        const response = await handleTxSignGuardExecution(request, fetchFn);
        return withCorsHeaders(result.withReceipt(response));
      }

      if (request.method === "GET" && pathname === "/v1/wallet-approvals") {
        const mppx = createMppxInstance(cfg);
        const result = await mppx.charge({
          amount: PRICES_USD.walletApprovals,
          description: "SkillShield EVM wallet ERC-20 & Permit2 approval exposure audit",
        })(request);
        if (result.status === 402) return withCorsHeaders(result.challenge);
        const response = await handleWalletApprovalsExecution(cfg.url, fetchFn);
        return withCorsHeaders(result.withReceipt(response));
      }

      return jsonResponse(
        {
          error: "not_found",
          message: `No route for ${request.method} ${pathname}. See /openapi.json or /llms.txt.`,
        },
        404
      );
    },
  };
}

export default createWorker();
