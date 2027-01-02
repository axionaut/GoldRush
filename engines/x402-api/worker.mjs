/**
 * GoldRush x402 Agentic Telemetry API
 *
 * Zero-dependency Cloudflare Worker & Node v20 Web API server exposing GoldRush's
 * live quant, DeFi yield, L2 gas, cross-venue spot, and zero-KYC bounty intelligence
 * behind x402 v2 HTTP 402 micropayments ($0.005 USDC on Base eip155:8453) settled
 * gaslessly via the PayAI facilitator (https://facilitator.payai.network).
 */

import { VERIFIED_SNAPSHOT } from "./snapshot.mjs";
import {
  MCP_TOOLS,
  createV3Routes,
  parseJsonOrTextBody,
} from "./v3_routes.mjs";
import { createV4BundleRoutes } from "./v4_bundles.mjs";
import { scanSkillMarkdown } from "./skill_shield.mjs";
import {
  TX_GUARD_PRICE_USDC_UNITS,
  WALLET_APPROVALS_PRICE_USDC_UNITS,
  createTxGuardRoutes,
} from "./tx_guard.mjs";
import {
  REDACT_BATCH_PRICE_USDC_UNITS,
  REPO_AUDIT_DEEP_PRICE_USDC_UNITS,
  TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS,
  createV5HighTicketRoutes,
} from "./v5_high_ticket.mjs";
import { createV6AgentPrimitiveRoutes } from "./v6_agent_primitives.mjs";

export const DEFAULT_FACILITATOR_URL = "https://facilitator.payai.network";
export const CDP_FACILITATOR_URL = "https://api.cdp.coinbase.com/platform/v2/x402";
export const OPENX402_FACILITATOR_URL = "https://facilitator.openx402.ai";
export const DEFAULT_FALLBACK_FACILITATOR_URL =
  "https://facilitator.ultravioletadao.xyz";
export const BASE_NETWORK_CAIP2 = "eip155:8453";
export const BASE_NETWORK_V1 = "base";
export const USDC_BASE_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const DEFAULT_PRICE_USDC_UNITS = "2000"; // $0.002 USDC (v32: repriced 6 dead $0.005 routes -> $0.002)
export const REDACT_PRICE_USDC_UNITS = "20000"; // $0.02 USDC (EXP-006 top-down ladder step 3) (6 decimals)
export const SAFETY_PRICE_USDC_UNITS = "2000"; // $0.002 USDC (6 decimals)
export const MICRO_PRICE_USDC_UNITS = "2000"; // $0.002 USDC (EXP-007 lift from $0.001 -> $0.002; 6 decimals)
export const BATCH_PRICE_USDC_UNITS = "100000"; // $0.10 USDC
export const REPO_BUNDLE_PRICE_USDC_UNITS = "250000"; // $0.25 USDC
export const DOSSIER_PRICE_USDC_UNITS = "500000"; // $0.50 USDC
export {
  TX_GUARD_PRICE_USDC_UNITS,
  WALLET_APPROVALS_PRICE_USDC_UNITS,
  REDACT_BATCH_PRICE_USDC_UNITS,
  REPO_AUDIT_DEEP_PRICE_USDC_UNITS,
  TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS,
};
export const MCP_REGISTRY_AUTH_PATH = "/.well-known/mcp-registry-auth";
export const MCP_REGISTRY_AUTH_LINE =
  "v=MCPv1; k=ed25519; p=oqocD0zgsxap6N1YQg9Z0clkHgjbee7sP6USU7sS9Gw=";
export const DEFAULT_OWNERSHIP_PROOF =
  "0x69cf31a009a88aceff0140eafefe5bc1fa4a887e3956696bc292c50304e83a777ea9790c0f758ee4b7d54308069ef0588fa553f638e293a90ad2891ce3f440181c";
export const FOUR02_INDEX_VERIFY_PATH = "/.well-known/402index-verify.txt";
export const FOUR02_INDEX_VERIFY_HASH =
  "126bfd55c59b418d0dea4a56f616f8d5fa51f81d7890fb3348717a1f88135374";
export const DEFAULT_MAX_TIMEOUT_SECONDS = 300;
export const UNCONFIGURED_PAY_TO_PLACEHOLDER =
  "0x000000000000000000000000000000000000dEaD";

const PRODUCTION_PAY_TO = "0x57c566173084465f10EeBcf89834D38cF42F8731";

const SERVICE_NAME = "GoldRush x402 Telemetry API";
const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const DEFAULT_USD_INR_FALLBACK = 92.9849;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, PAYMENT-SIGNATURE, X-PAYMENT",
  "Access-Control-Expose-Headers":
    "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE, X-GoldRush-PayTo-Status",
};

const RPC_CHAINS = {
  base: {
    chainId: 8453,
    rpc: "https://base-rpc.publicnode.com",
    rpcs: [
      "https://base-rpc.publicnode.com",
      "https://gateway.tenderly.co/public/base",
      "https://base.drpc.org",
      "https://mainnet.base.org",
      "https://base-pokt.nodies.app",
    ],
    nativeToken: "ETH",
    usdcAddress: USDC_BASE_ADDRESS,
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: true,
  },
  optimism: {
    chainId: 10,
    rpc: "https://mainnet.optimism.io",
    rpcs: ["https://mainnet.optimism.io", "https://optimism-rpc.publicnode.com"],
    nativeToken: "ETH",
    usdcAddress: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: null,
  },
  arbitrum: {
    chainId: 42161,
    rpc: "https://arb1.arbitrum.io/rpc",
    rpcs: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    nativeToken: "ETH",
    usdcAddress: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: true,
  },
  polygon: {
    chainId: 137,
    rpc: "https://polygon-bor-rpc.publicnode.com",
    rpcs: ["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"],
    nativeToken: "POL",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: null,
  },
  ethereum: {
    chainId: 1,
    rpc: "https://ethereum-rpc.publicnode.com",
    rpcs: ["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"],
    nativeToken: "ETH",
    usdcAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: true,
    sparklendFlashFeeBps: 0,
  },
};

const KRAKEN_ASSET_MAP = {
  BTC: "XBTUSD",
  ETH: "ETHUSD",
  SOL: "SOLUSD",
  LINK: "LINKUSD",
  AVAX: "AVAXUSD",
  DOGE: "XDGUSD",
};

const WALLET_BALANCE_CHAIN_KEYS = ["base", "optimism", "arbitrum", "ethereum"];

export function encodeBase64Json(value) {
  const bytes = textEncoder.encode(JSON.stringify(value));
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function decodeBase64Json(raw) {
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return JSON.parse(textDecoder.decode(bytes));
}

export function parsePaymentHeader(rawHeader) {
  if (!rawHeader || typeof rawHeader !== "string") {
    return null;
  }
  const trimmed = rawHeader.trim();
  if (!trimmed) {
    return null;
  }
  try {
    if (trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === "object" ? parsed : null;
    }
    const decoded = decodeBase64Json(trimmed);
    return decoded && typeof decoded === "object" ? decoded : null;
  } catch {
    return null;
  }
}

export function resolvePayTo(env = {}) {
  const candidate = String(env?.PAY_TO_ADDRESS || "").trim();
  const isValidSyntax = EVM_ADDRESS_RE.test(candidate);
  const isZeroOrBurn =
    candidate.toLowerCase() === "0x0000000000000000000000000000000000000000" ||
    candidate.toLowerCase() === UNCONFIGURED_PAY_TO_PLACEHOLDER.toLowerCase();

  if (isValidSyntax && !isZeroOrBurn) {
    return {
      address: candidate,
      configured: true,
      status: "configured",
    };
  }

  return {
    address: UNCONFIGURED_PAY_TO_PLACEHOLDER,
    configured: false,
    status: candidate ? "invalid_fallback_placeholder" : "placeholder_unconfigured",
  };
}

function getConfig(env = {}) {
  const payTo = resolvePayTo(env);
  const facilitatorUrl = String(
    env?.FACILITATOR_URL || DEFAULT_FACILITATOR_URL
  ).replace(/\/+$/, "");
  const fallbackFacilitatorUrl =
    env?.FACILITATOR_FALLBACK_URL !== undefined
      ? String(env.FACILITATOR_FALLBACK_URL).replace(/\/+$/, "")
      : facilitatorUrl === DEFAULT_FACILITATOR_URL
      ? DEFAULT_FALLBACK_FACILITATOR_URL
      : "";
  const network = String(env?.NETWORK || BASE_NETWORK_CAIP2).trim();
  const asset = String(env?.USDC_BASE_ADDRESS || USDC_BASE_ADDRESS).trim();
  const amount = String(
    env?.PRICE_USDC_UNITS || DEFAULT_PRICE_USDC_UNITS
  ).trim();
  const maxTimeoutSeconds = Number(
    env?.MAX_TIMEOUT_SECONDS || DEFAULT_MAX_TIMEOUT_SECONDS
  );
  const payaiApiKey = String(env?.PAYAI_API_KEY || "").trim();
  const cdpApiKeyId = String(env?.CDP_API_KEY_ID || "").trim();
  const cdpApiKeySecret = String(env?.CDP_API_KEY_SECRET || "").trim();
  const cdpConfigured = Boolean(cdpApiKeyId && cdpApiKeySecret);
  const allowPlaceholderPayTo =
    String(env?.ALLOW_PLACEHOLDER_PAYTO || "").toLowerCase() === "true";
  const onelyProxySecret = String(env?.ONELY_PROXY_SECRET || "").trim();
  const ownershipProof = String(
    env?.OWNERSHIP_PROOF ||
      (payTo.address.toLowerCase() === PRODUCTION_PAY_TO.toLowerCase()
        ? DEFAULT_OWNERSHIP_PROOF
        : "")
  ).trim();
  const facilitatorCascade = [];
  if (
    cdpConfigured &&
    (facilitatorUrl === CDP_FACILITATOR_URL ||
      facilitatorUrl === DEFAULT_FACILITATOR_URL)
  ) {
    facilitatorCascade.push(CDP_FACILITATOR_URL);
  }
  if (!facilitatorCascade.includes(facilitatorUrl)) {
    facilitatorCascade.push(facilitatorUrl);
  }
  if (env?.FACILITATOR_FALLBACK_URL !== undefined) {
    if (fallbackFacilitatorUrl && !facilitatorCascade.includes(fallbackFacilitatorUrl)) {
      facilitatorCascade.push(fallbackFacilitatorUrl);
    }
  } else if (
    facilitatorUrl === DEFAULT_FACILITATOR_URL ||
    facilitatorUrl === CDP_FACILITATOR_URL
  ) {
    for (const urlItem of [
      DEFAULT_FACILITATOR_URL,
      OPENX402_FACILITATOR_URL,
      DEFAULT_FALLBACK_FACILITATOR_URL,
    ]) {
      if (!facilitatorCascade.includes(urlItem)) {
        facilitatorCascade.push(urlItem);
      }
    }
  }
  const effectivePrimaryFacilitator = facilitatorCascade[0] || facilitatorUrl;

  return {
    payTo,
    facilitatorUrl: effectivePrimaryFacilitator,
    fallbackFacilitatorUrl,
    facilitatorCascade,
    cdpApiKeyId,
    cdpApiKeySecret,
    cdpConfigured,
    network,
    asset,
    amount,
    maxTimeoutSeconds: Number.isFinite(maxTimeoutSeconds)
      ? maxTimeoutSeconds
      : DEFAULT_MAX_TIMEOUT_SECONDS,
    payaiApiKey,
    allowPlaceholderPayTo,
    ownershipProof,
    onelyProxySecret,
  };
}

function timingSafeEqualStr(a, b) {
  const s1 = String(a ?? "");
  const s2 = String(b ?? "");
  if (!s1 || s1.length !== s2.length) return false;
  let diff = 0;
  for (let i = 0; i < s1.length; i += 1) {
    diff |= s1.charCodeAt(i) ^ s2.charCodeAt(i);
  }
  return diff === 0;
}

function jsonResponse(payload, status = 200, extraHeaders = {}, statusText) {
  const init = {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  };
  if (statusText) {
    init.statusText = statusText;
  }
  return new Response(JSON.stringify(payload, null, 2), init);
}

async function fetchJsonWithTimeout(fetchFn, url, options = {}, timeoutMs = 4500) {
  const res = await fetchFn(url, {
    ...options,
    headers: {
      "User-Agent": "GoldRush-x402/4.0",
      Accept: "application/json",
      ...(options.headers || {}),
    },
    signal: options.signal || AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

async function fetchRpcBatchWithFallback(fetchFn, cfg, calls, timeoutMs = 3500) {
  const candidates =
    Array.isArray(cfg?.rpcs) && cfg.rpcs.length > 0 ? cfg.rpcs : [cfg?.rpc].filter(Boolean);
  const payload = calls.map((c, idx) => ({
    jsonrpc: "2.0",
    id: idx + 1,
    method: c.method,
    params: c.params,
  }));
  let lastErr = null;
  for (const rpcUrl of candidates) {
    try {
      const batch = await fetchJsonWithTimeout(
        fetchFn,
        rpcUrl,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        timeoutMs
      );
      if (!Array.isArray(batch)) {
        throw new Error("Non-array batch RPC response");
      }
      const ordered = calls.map((_, idx) => batch.find((item) => item?.id === idx + 1) || batch[idx]);
      if (ordered.some((item) => !item || item.error || item.result === undefined)) {
        throw new Error(ordered.find((item) => item?.error)?.error?.message || "Invalid RPC result");
      }
      return { results: ordered.map((item) => item.result), rpcUsed: rpcUrl };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("All RPC endpoints unreachable");
}

function roundTo(value, decimals = 4) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function parsePositiveNumber(raw, fallback, { min = 0, max = Infinity } = {}) {
  if (raw === null || raw === undefined || raw === "") {
    return fallback;
  }
  const n = Number(raw);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, n));
}

async function getFundingArbTelemetry(url, fetchFn) {
  const minApy = parsePositiveNumber(url.searchParams.get("min_apy"), 0, {
    min: 0,
    max: 100000,
  });
  const limit = Math.floor(
    parsePositiveNumber(url.searchParams.get("limit"), 15, { min: 1, max: 50 })
  );
  const venueFilter = String(
    url.searchParams.get("venue") || "all"
  ).toLowerCase();

  const opportunities = [];
  const venuesStatus = {};

  const [bybitRes, hlRes] = await Promise.allSettled([
    venueFilter === "all" || venueFilter === "bybit"
      ? fetchJsonWithTimeout(
          fetchFn,
          "https://api.bybit.com/v5/market/tickers?category=linear"
        )
      : Promise.resolve(null),
    venueFilter === "all" || venueFilter === "hyperliquid"
      ? fetchJsonWithTimeout(fetchFn, "https://api.hyperliquid.xyz/info", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "metaAndAssetCtxs" }),
        })
      : Promise.resolve(null),
  ]);

  if (bybitRes.status === "fulfilled" && bybitRes.value?.result?.list) {
    const list = bybitRes.value.result.list;
    venuesStatus.bybit = `OK (${list.length} pairs)`;
    for (const item of list) {
      const rate = Number(item.fundingRate);
      const markPrice = Number(item.markPrice);
      const vol24h = Number(item.turnover24h || 0);
      if (!Number.isFinite(rate) || rate <= 0 || vol24h < 100000) {
        continue;
      }
      const apyPct = rate * 3 * 365 * 100;
      const dailyRate = rate * 3;
      opportunities.push({
        symbol: item.symbol,
        asset: String(item.symbol || "").replace(/USDT$|PERP$/i, ""),
        venue: "Bybit Linear",
        interval: "8h",
        rate_pct: roundTo(rate * 100, 5),
        apy_pct: roundTo(apyPct, 2),
        mark_price: markPrice,
        volume_24h_usd: Math.round(vol24h),
        breakeven_days: roundTo(0.001 / dailyRate, 2),
        strategy: "Long Spot + Short Perp",
      });
    }
  } else if (venueFilter === "all" || venueFilter === "bybit") {
    venuesStatus.bybit = "UNAVAILABLE";
  }

  if (
    hlRes.status === "fulfilled" &&
    Array.isArray(hlRes.value) &&
    Array.isArray(hlRes.value[0]?.universe) &&
    Array.isArray(hlRes.value[1])
  ) {
    const universe = hlRes.value[0].universe;
    const ctxs = hlRes.value[1];
    venuesStatus.hyperliquid = `OK (${universe.length} pairs)`;
    for (let i = 0; i < Math.min(universe.length, ctxs.length); i += 1) {
      const meta = universe[i];
      const ctx = ctxs[i];
      const rate = Number(ctx?.funding);
      const markPrice = Number(ctx?.markPx);
      const vol24h = Number(ctx?.dayNtlVlm || 0);
      if (!Number.isFinite(rate) || rate <= 0 || vol24h < 100000) {
        continue;
      }
      const apyPct = rate * 24 * 365 * 100;
      const dailyRate = rate * 24;
      opportunities.push({
        symbol: `${meta.name}-PERP`,
        asset: meta.name,
        venue: "Hyperliquid",
        interval: "1h",
        rate_pct: roundTo(rate * 100, 5),
        apy_pct: roundTo(apyPct, 2),
        mark_price: markPrice,
        volume_24h_usd: Math.round(vol24h),
        breakeven_days: roundTo(0.001 / dailyRate, 2),
        strategy: "Long Spot + Short Perp",
      });
    }
  } else if (venueFilter === "all" || venueFilter === "hyperliquid") {
    venuesStatus.hyperliquid = "UNAVAILABLE";
  }

  if (opportunities.length > 0) {
    const filtered = opportunities
      .filter((o) => o.apy_pct >= minApy)
      .sort((a, b) => b.apy_pct - a.apy_pct)
      .slice(0, limit);
    return {
      engine: "funding-arb",
      source_mode: Object.values(venuesStatus).includes("UNAVAILABLE")
        ? "partial_live"
        : "live",
      fetched_at: new Date().toISOString(),
      venues_status: venuesStatus,
      total_opportunities: opportunities.length,
      filters: { min_apy: minApy, venue: venueFilter, limit },
      top_opportunities: filtered,
    };
  }

  const fallbackList = VERIFIED_SNAPSHOT.fundingArb.top_opportunities
    .filter((o) => {
      if (o.apy_pct < minApy) return false;
      if (venueFilter === "bybit") return o.venue.toLowerCase().includes("bybit");
      if (venueFilter === "hyperliquid")
        return o.venue.toLowerCase().includes("hyperliquid");
      return true;
    })
    .slice(0, limit);

  return {
    ...VERIFIED_SNAPSHOT.fundingArb,
    source_mode: "snapshot_fallback",
    snapshot_updated_at: VERIFIED_SNAPSHOT.fundingArb.updated_at,
    filters: { min_apy: minApy, venue: venueFilter, limit },
    top_opportunities: fallbackList,
  };
}

async function getDefiYieldTelemetry(url, fetchFn) {
  const chainFilter = String(url.searchParams.get("chain") || "all").trim();
  const minTvl = parsePositiveNumber(url.searchParams.get("min_tvl"), 5000000, {
    min: 0,
    max: 1e12,
  });
  const limit = Math.floor(
    parsePositiveNumber(url.searchParams.get("limit"), 15, { min: 1, max: 50 })
  );

  try {
    const data = await fetchJsonWithTimeout(
      fetchFn,
      "https://yields.llama.fi/pools",
      {},
      5500
    );
    const pools = Array.isArray(data?.data) ? data.data : [];
    const matching = [];
    for (const p of pools) {
      if (!p.stablecoin) continue;
      const symbol = String(p.symbol || "").toUpperCase();
      if (!symbol.includes("USDC")) continue;
      const tvl = Number(p.tvlUsd || 0);
      const apy = Number(p.apy || 0);
      if (tvl < minTvl || apy <= 0 || apy > 200) continue;
      if (
        chainFilter.toLowerCase() !== "all" &&
        String(p.chain || "").toLowerCase() !== chainFilter.toLowerCase()
      ) {
        continue;
      }
      matching.push({
        project: p.project,
        chain: p.chain,
        symbol: p.symbol,
        asset_class: "Stablecoin",
        tvl_usd: Math.round(tvl),
        apy_base_pct: roundTo(Number(p.apyBase || 0), 2),
        apy_total_pct: roundTo(apy, 2),
        pool_id: p.pool,
      });
    }

    matching.sort((a, b) => b.apy_total_pct - a.apy_total_pct);
    return {
      engine: "defi-yield",
      source_mode: "live",
      fetched_at: new Date().toISOString(),
      min_tvl_usd: minTvl,
      chain_filter: chainFilter,
      total_matching_pools: matching.length,
      top_pools: matching.slice(0, limit),
    };
  } catch {
    const fallbackPools = VERIFIED_SNAPSHOT.defiYield.top_pools
      .filter((p) => {
        if (p.tvl_usd < minTvl) return false;
        if (
          chainFilter.toLowerCase() !== "all" &&
          p.chain.toLowerCase() !== chainFilter.toLowerCase()
        ) {
          return false;
        }
        return true;
      })
      .slice(0, limit);

    return {
      ...VERIFIED_SNAPSHOT.defiYield,
      source_mode: "snapshot_fallback",
      snapshot_updated_at: VERIFIED_SNAPSHOT.defiYield.updated_at,
      min_tvl_usd: minTvl,
      chain_filter: chainFilter,
      top_pools: fallbackPools,
    };
  }
}

async function fetchCoinbaseTicker(fetchFn, pair) {
  const data = await fetchJsonWithTimeout(
    fetchFn,
    `https://api.exchange.coinbase.com/products/${pair}/ticker`,
    { headers: { "User-Agent": "GoldRush-x402/1.0" } },
    3500
  );
  const bid = Number(data?.bid);
  const ask = Number(data?.ask);
  const price = Number(data?.price);
  if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0) {
    return {
      bid,
      ask,
      mid: (bid + ask) / 2,
    };
  }
  if (Number.isFinite(price) && price > 0) {
    return {
      bid: price,
      ask: price,
      mid: price,
    };
  }
  return null;
}

async function fetchCoinbaseSpot(fetchFn, pair) {
  const ticker = await fetchCoinbaseTicker(fetchFn, pair);
  return ticker ? ticker.mid : null;
}

async function getL2GasTelemetry(url, fetchFn) {
  const chainFilter = String(
    url.searchParams.get("chain") || "all"
  ).toLowerCase();
  const gasUnits = Math.floor(
    parsePositiveNumber(url.searchParams.get("gas_units"), 350000, {
      min: 21000,
      max: 10000000,
    })
  );

  const selectedChains = Object.entries(RPC_CHAINS).filter(
    ([name]) => chainFilter === "all" || name === chainFilter
  );
  const targetChains =
    selectedChains.length > 0 ? selectedChains : Object.entries(RPC_CHAINS);

  const [ethSpotRes, polSpotRes] = await Promise.allSettled([
    fetchCoinbaseSpot(fetchFn, "ETH-USD"),
    fetchCoinbaseSpot(fetchFn, "POL-USD"),
  ]);

  const spotPrices = {
    ETH:
      ethSpotRes.status === "fulfilled" && ethSpotRes.value
        ? roundTo(ethSpotRes.value, 3)
        : VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd.ETH,
    POL:
      polSpotRes.status === "fulfilled" && polSpotRes.value
        ? roundTo(polSpotRes.value, 4)
        : VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd.POL,
  };

  const chainResults = {};
  let liveCount = 0;

  await Promise.all(
    targetChains.map(async ([name, cfg]) => {
      try {
        const { results: [gasHex, blockHex], rpcUsed } = await fetchRpcBatchWithFallback(
          fetchFn,
          cfg,
          [
            { method: "eth_gasPrice", params: [] },
            { method: "eth_blockNumber", params: [] },
          ],
          3500
        );

        const gasWei = parseInt(gasHex || "0x0", 16);
        const blockNumber = parseInt(blockHex || "0x0", 16);
        if (!Number.isFinite(gasWei) || gasWei <= 0) {
          throw new Error("Invalid gasPrice");
        }

        const gasPriceGwei = gasWei / 1e9;
        const execCostNative = (gasWei * gasUnits) / 1e18;
        const nativePrice = spotPrices[cfg.nativeToken];
        const totalCostUsd = execCostNative * nativePrice;
        liveCount += 1;

        chainResults[name] = {
          chain: name,
          native_token: cfg.nativeToken,
          native_price_usd: nativePrice,
          reachable: true,
          rpc_used: rpcUsed,
          block_number: blockNumber,
          gas_price_gwei: roundTo(gasPriceGwei, 6),
          flash_arb_gas_units: gasUnits,
          l2_exec_cost_native: Number(execCostNative.toExponential(4)),
          total_flash_arb_cost_usd: roundTo(totalCostUsd, 6),
          txs_per_1_usd: totalCostUsd > 0 ? roundTo(1 / totalCostUsd, 1) : null,
          aave_v3_flash_fee_bps: cfg.aaveV3FlashFeeBps,
          balancer_v2_flash_fee_pct: cfg.balancerV2FlashFeePct,
          morpho_blue_deployed: cfg.morphoBlueDeployed,
          ...(cfg.sparklendFlashFeeBps !== undefined
            ? { sparklend_flash_fee_bps: cfg.sparklendFlashFeeBps }
            : {}),
          source_mode: "live",
        };
      } catch {
        const snap = VERIFIED_SNAPSHOT.l2Gas.chains[name];
        if (snap) {
          const scaledCost =
            (snap.total_flash_arb_cost_usd * gasUnits) /
            snap.flash_arb_gas_units;
          chainResults[name] = {
            ...snap,
            flash_arb_gas_units: gasUnits,
            total_flash_arb_cost_usd: roundTo(scaledCost, 6),
            txs_per_1_usd: scaledCost > 0 ? roundTo(1 / scaledCost, 1) : null,
            source_mode: "snapshot_fallback",
          };
        }
      }
    })
  );

  const sourceMode =
    liveCount === targetChains.length
      ? "live"
      : liveCount > 0
      ? "partial_live"
      : "snapshot_fallback";

  return {
    engine: "seed-hunter-l2-gas",
    source_mode: sourceMode,
    fetched_at: new Date().toISOString(),
    gas_units: gasUnits,
    spot_prices_usd: spotPrices,
    chains: chainResults,
  };
}

async function getSpotArbTelemetry(url, fetchFn) {
  const defaultAssets = ["BTC", "ETH", "SOL", "LINK", "AVAX", "DOGE"];
  const rawAssets = url.searchParams.get("assets");
  const requestedAssets = rawAssets
    ? rawAssets
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 10)
    : defaultAssets;
  const feePct = parsePositiveNumber(url.searchParams.get("fee_pct"), 0.2, {
    min: 0,
    max: 5,
  });

  const krakenMap = KRAKEN_ASSET_MAP;

  try {
    const krakenPairs = requestedAssets
      .map((a) => krakenMap[a])
      .filter(Boolean)
      .concat(["DAIUSD", "USDTZUSD", "USDCUSD"]);

    const [hlRes, krakenRes, ...cbRes] = await Promise.all([
      fetchJsonWithTimeout(fetchFn, "https://api.hyperliquid.xyz/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "allMids" }),
      }),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.kraken.com/0/public/Ticker?pair=${krakenPairs.join(",")}`
      ),
      ...requestedAssets.map((a) =>
        fetchCoinbaseSpot(fetchFn, `${a}-USD`).catch(() => null)
      ),
    ]);

    const krakenResult = krakenRes?.result || {};
    const krakenQuotes = {};
    for (const [asset, kCode] of Object.entries(krakenMap)) {
      const entry =
        krakenResult[kCode] ||
        Object.entries(krakenResult).find(([k]) => k.includes(asset))?.[1];
      if (entry?.b?.[0] && entry?.a?.[0]) {
        krakenQuotes[asset] = (Number(entry.b[0]) + Number(entry.a[0])) / 2;
      }
    }

    const spreads = [];
    for (let i = 0; i < requestedAssets.length; i += 1) {
      const asset = requestedAssets[i];
      const quotes = {};
      if (cbRes[i]) quotes.Coinbase = roundTo(cbRes[i], 6);
      if (krakenQuotes[asset]) quotes.Kraken = roundTo(krakenQuotes[asset], 6);
      if (hlRes?.[asset]) quotes.Hyperliquid = roundTo(Number(hlRes[asset]), 6);

      const entries = Object.entries(quotes).filter(
        ([, v]) => Number.isFinite(v) && v > 0
      );
      if (entries.length < 2) continue;

      entries.sort((a, b) => a[1] - b[1]);
      const [buyVenue, buyPrice] = entries[0];
      const [sellVenue, sellPrice] = entries[entries.length - 1];
      const grossPct = ((sellPrice - buyPrice) / buyPrice) * 100;
      const netPct = grossPct - feePct;

      spreads.push({
        asset,
        buy_venue: buyVenue,
        buy_price: buyPrice,
        sell_venue: sellVenue,
        sell_price: sellPrice,
        gross_spread_pct: roundTo(grossPct, 4),
        net_spread_pct: roundTo(netPct, 4),
        actionable: netPct > 0,
        quotes,
      });
    }

    spreads.sort((a, b) => b.net_spread_pct - a.net_spread_pct);

    const stablecoinPegs = [];
    for (const [label, key] of [
      ["DAI/USD", "DAIUSD"],
      ["USDT/USD", "USDTZUSD"],
      ["USDC/USD", "USDCUSD"],
    ]) {
      const entry = krakenResult[key];
      if (entry?.b?.[0] && entry?.a?.[0]) {
        const bid = Number(entry.b[0]);
        const ask = Number(entry.a[0]);
        const mid = (bid + ask) / 2;
        stablecoinPegs.push({
          venue: "Kraken",
          pair: label,
          bid: roundTo(bid, 5),
          ask: roundTo(ask, 5),
          mid: roundTo(mid, 5),
          deviation_bps: roundTo((mid - 1) * 10000, 2),
        });
      }
    }

    if (spreads.length > 0) {
      return {
        engine: "spot-arb",
        source_mode: "live",
        fetched_at: new Date().toISOString(),
        fee_assumption_pct: feePct,
        spreads,
        stablecoin_pegs:
          stablecoinPegs.length > 0
            ? stablecoinPegs
            : VERIFIED_SNAPSHOT.spotArb.stablecoin_pegs,
      };
    }
  } catch {
    // Fallback below
  }

  return {
    ...VERIFIED_SNAPSHOT.spotArb,
    source_mode: "snapshot_fallback",
    snapshot_updated_at: VERIFIED_SNAPSHOT.spotArb.updated_at,
    fee_assumption_pct: feePct,
    spreads: VERIFIED_SNAPSHOT.spotArb.spreads
      .filter((s) => requestedAssets.includes(s.asset))
      .map((s) => {
        const net = roundTo(s.gross_spread_pct - feePct, 4);
        return { ...s, net_spread_pct: net, actionable: net > 0 };
      }),
  };
}

function parseBigIntHex(hex) {
  if (!hex || typeof hex !== "string" || hex === "0x") {
    return 0n;
  }
  return BigInt(hex);
}

function formatUnitsFromBigInt(value, decimals) {
  const str = value.toString().padStart(decimals + 1, "0");
  const whole = str.slice(0, str.length - decimals);
  const frac = str.slice(str.length - decimals).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

function getRoutePriceUnits(routeSpec, config) {
  if (routeSpec?.priceUnits) {
    return String(routeSpec.priceUnits);
  }
  return String(config?.amount || DEFAULT_PRICE_USDC_UNITS);
}

async function getPriceTelemetry(url, fetchFn) {
  const defaultAssets = ["BTC", "ETH", "SOL"];
  const rawAssets = url.searchParams.get("assets");
  const requestedAssets = rawAssets
    ? rawAssets
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 10)
    : defaultAssets;
  const assetsList = requestedAssets.length > 0 ? requestedAssets : defaultAssets;

  const krakenPairs = assetsList
    .map((a) => KRAKEN_ASSET_MAP[a])
    .filter(Boolean);

  const [fxRes, hlRes, krakenRes, ...cbRes] = await Promise.allSettled([
    fetchJsonWithTimeout(
      fetchFn,
      "https://api.coinbase.com/v2/exchange-rates?currency=USD",
      { headers: { "User-Agent": "GoldRush-x402/1.0" } },
      3500
    ),
    fetchJsonWithTimeout(fetchFn, "https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "allMids" }),
    }),
    krakenPairs.length > 0
      ? fetchJsonWithTimeout(
          fetchFn,
          `https://api.kraken.com/0/public/Ticker?pair=${krakenPairs.join(",")}`
        )
      : Promise.resolve({ result: {} }),
    ...assetsList.map((a) => fetchCoinbaseTicker(fetchFn, `${a}-USD`)),
  ]);

  let usdInrRate = DEFAULT_USD_INR_FALLBACK;
  let fxSourceMode = "snapshot_fallback";
  if (fxRes.status === "fulfilled") {
    const parsedFx = Number(fxRes.value?.data?.rates?.INR);
    if (Number.isFinite(parsedFx) && parsedFx > 0) {
      usdInrRate = roundTo(parsedFx, 4);
      fxSourceMode = "live";
    }
  }

  const hlMids =
    hlRes.status === "fulfilled" && hlRes.value && typeof hlRes.value === "object"
      ? hlRes.value
      : null;
  const krakenResult =
    krakenRes.status === "fulfilled" && krakenRes.value?.result
      ? krakenRes.value.result
      : {};

  const assets = {};
  let liveAssetsCount = 0;

  for (let i = 0; i < assetsList.length; i += 1) {
    const asset = assetsList[i];
    const venues = {};
    const bookQuotes = [];

    const cbTicker = cbRes[i]?.status === "fulfilled" ? cbRes[i].value : null;
    if (cbTicker) {
      const cbQuote = {
        bid: roundTo(cbTicker.bid, 6),
        ask: roundTo(cbTicker.ask, 6),
        mid: roundTo(cbTicker.mid, 6),
      };
      venues.Coinbase = cbQuote;
      bookQuotes.push({ venue: "Coinbase", ...cbQuote });
    }

    const kCode = KRAKEN_ASSET_MAP[asset];
    const krakenEntry =
      (kCode && krakenResult[kCode]) ||
      Object.entries(krakenResult).find(([k]) => k.includes(asset))?.[1];
    if (krakenEntry?.b?.[0] && krakenEntry?.a?.[0]) {
      const bid = Number(krakenEntry.b[0]);
      const ask = Number(krakenEntry.a[0]);
      if (Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0) {
        const krakenQuote = {
          bid: roundTo(bid, 6),
          ask: roundTo(ask, 6),
          mid: roundTo((bid + ask) / 2, 6),
        };
        venues.Kraken = krakenQuote;
        bookQuotes.push({ venue: "Kraken", ...krakenQuote });
      }
    }

    const hlMid = Number(hlMids?.[asset]);
    if (Number.isFinite(hlMid) && hlMid > 0) {
      venues.Hyperliquid = { mid: roundTo(hlMid, 6) };
    }

    const venueMids = Object.values(venues)
      .map((v) => v.mid)
      .filter((v) => Number.isFinite(v) && v > 0);

    if (venueMids.length > 0) {
      liveAssetsCount += 1;
      const avgMid = venueMids.reduce((acc, v) => acc + v, 0) / venueMids.length;
      const minMid = Math.min(...venueMids);
      const maxMid = Math.max(...venueMids);

      let bestBidEntry = null;
      let bestAskEntry = null;
      if (bookQuotes.length > 0) {
        bestBidEntry = bookQuotes.reduce((best, q) =>
          q.bid > best.bid ? q : best
        );
        bestAskEntry = bookQuotes.reduce((best, q) =>
          q.ask < best.ask ? q : best
        );
      } else {
        bestBidEntry = { venue: "Hyperliquid", bid: venues.Hyperliquid.mid };
        bestAskEntry = { venue: "Hyperliquid", ask: venues.Hyperliquid.mid };
      }

      const spreadUsd = roundTo(bestAskEntry.ask - bestBidEntry.bid, 6);
      const spreadBps =
        bestBidEntry.bid > 0
          ? roundTo(((bestAskEntry.ask - bestBidEntry.bid) / bestBidEntry.bid) * 10000, 4)
          : 0;
      const crossVenueSpreadPct =
        venueMids.length >= 2 && minMid > 0
          ? roundTo(((maxMid - minMid) / minMid) * 100, 4)
          : 0;
      const priceUsd = roundTo(avgMid, 6);

      assets[asset] = {
        asset,
        price_usd: priceUsd,
        price_inr: roundTo(priceUsd * usdInrRate, 2),
        best_bid: bestBidEntry.bid,
        best_bid_venue: bestBidEntry.venue,
        best_ask: bestAskEntry.ask,
        best_ask_venue: bestAskEntry.venue,
        spread_usd: spreadUsd,
        spread_bps: spreadBps,
        cross_venue_spread_pct: crossVenueSpreadPct,
        venues,
        source_mode: "live",
      };
      continue;
    }

    const snapSpread = VERIFIED_SNAPSHOT.spotArb.spreads.find(
      (s) => s.asset === asset
    );
    const snapGasSpot = VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd[asset];
    if (snapSpread) {
      const snapMids = Object.values(snapSpread.quotes);
      const avgSnap =
        snapMids.reduce((acc, v) => acc + v, 0) / snapMids.length;
      const priceUsd = roundTo(avgSnap, 6);
      assets[asset] = {
        asset,
        price_usd: priceUsd,
        price_inr: roundTo(priceUsd * usdInrRate, 2),
        best_bid: snapSpread.buy_price,
        best_bid_venue: snapSpread.buy_venue,
        best_ask: snapSpread.sell_price,
        best_ask_venue: snapSpread.sell_venue,
        spread_usd: roundTo(snapSpread.sell_price - snapSpread.buy_price, 6),
        spread_bps: roundTo(snapSpread.gross_spread_pct * 100, 4),
        cross_venue_spread_pct: snapSpread.gross_spread_pct,
        venues: Object.fromEntries(
          Object.entries(snapSpread.quotes).map(([venue, mid]) => [venue, { mid }])
        ),
        source_mode: "snapshot_fallback",
      };
    } else if (snapGasSpot) {
      assets[asset] = {
        asset,
        price_usd: snapGasSpot,
        price_inr: roundTo(snapGasSpot * usdInrRate, 2),
        best_bid: snapGasSpot,
        best_bid_venue: "Snapshot",
        best_ask: snapGasSpot,
        best_ask_venue: "Snapshot",
        spread_usd: 0,
        spread_bps: 0,
        cross_venue_spread_pct: 0,
        venues: { Snapshot: { mid: snapGasSpot } },
        source_mode: "snapshot_fallback",
      };
    }
  }

  const sourceMode =
    liveAssetsCount === assetsList.length && fxSourceMode === "live"
      ? "live"
      : liveAssetsCount > 0 || fxSourceMode === "live"
      ? "partial_live"
      : "snapshot_fallback";

  return {
    engine: "spot-price-fx",
    source_mode: sourceMode,
    fetched_at: new Date().toISOString(),
    requested_assets: assetsList,
    fx: {
      pair: "USD/INR",
      rate: usdInrRate,
      source: "coinbase",
      source_mode: fxSourceMode,
    },
    assets,
  };
}

function validateWalletBalanceParams(url) {
  const address = String(url.searchParams.get("address") || "").trim();
  if (!EVM_ADDRESS_RE.test(address)) {
    return {
      error: "invalid_address",
      message:
        "Query parameter 'address' is required and must be a valid 0x-prefixed 40-hex-char EVM address.",
      example: "?address=0x57c566173084465f10EeBcf89834D38cF42F8731&chain=base",
    };
  }
  const chain = String(url.searchParams.get("chain") || "base")
    .trim()
    .toLowerCase();
  if (chain !== "all" && !WALLET_BALANCE_CHAIN_KEYS.includes(chain)) {
    return {
      error: "unsupported_chain",
      message: `Unsupported chain '${chain}'. Use one of: ${WALLET_BALANCE_CHAIN_KEYS.join(", ")}, all.`,
      supported_chains: [...WALLET_BALANCE_CHAIN_KEYS, "all"],
    };
  }
  return null;
}

async function getWalletBalanceTelemetry(url, fetchFn) {
  const validationError = validateWalletBalanceParams(url);
  if (validationError) {
    return {
      engine: "wallet-balance",
      ok: false,
      source_mode: "invalid_input",
      ...validationError,
    };
  }

  const address = String(url.searchParams.get("address") || "").trim();
  const chainFilter = String(url.searchParams.get("chain") || "base")
    .trim()
    .toLowerCase();
  const targetChainKeys =
    chainFilter === "all" ? WALLET_BALANCE_CHAIN_KEYS : [chainFilter];

  const balanceOfCalldata =
    "0x70a08231" + address.slice(2).toLowerCase().padStart(64, "0");

  const ethSpotPromise = fetchCoinbaseSpot(fetchFn, "ETH-USD").catch(() => null);

  const balances = {};
  let liveCount = 0;

  const chainEntries = await Promise.all(
    targetChainKeys.map(async (chainName) => {
      const cfg = RPC_CHAINS[chainName];
      try {
        const { results: [ethHex, usdcHex], rpcUsed } = await fetchRpcBatchWithFallback(
          fetchFn,
          cfg,
          [
            { method: "eth_getBalance", params: [address, "latest"] },
            { method: "eth_call", params: [{ to: cfg.usdcAddress, data: balanceOfCalldata }, "latest"] },
          ],
          3500
        );
        return { chainName, cfg, rpcUsed, wei: parseBigIntHex(ethHex), usdcRaw: parseBigIntHex(usdcHex) };
      } catch (err) {
        return { chainName, cfg, error: err?.message || "RPC unreachable" };
      }
    })
  );

  const ethSpotRes = await ethSpotPromise;
  const ethPriceUsd =
    ethSpotRes && Number.isFinite(ethSpotRes)
      ? roundTo(ethSpotRes, 3)
      : VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd.ETH;

  let totalUsd = 0;
  for (const item of chainEntries) {
    const { chainName, cfg } = item;
    if (item.error) {
      balances[chainName] = {
        chain: chainName,
        chain_id: cfg.chainId,
        reachable: false,
        rpc_used: cfg.rpc,
        native_token: cfg.nativeToken,
        usdc_contract: cfg.usdcAddress,
        error: item.error,
        source_mode: "rpc_unavailable",
      };
      continue;
    }

    const nativeBalanceStr = formatUnitsFromBigInt(item.wei, 18);
    const usdcBalanceStr = formatUnitsFromBigInt(item.usdcRaw, 6);
    const nativeUsd = roundTo(Number(nativeBalanceStr) * ethPriceUsd, 4);
    const usdcUsd = roundTo(Number(usdcBalanceStr), 6);
    const chainTotalUsd = roundTo(nativeUsd + usdcUsd, 4);

    liveCount += 1;
    totalUsd = roundTo(totalUsd + chainTotalUsd, 4);

    balances[chainName] = {
      chain: chainName,
      chain_id: cfg.chainId,
      reachable: true,
      rpc_used: item.rpcUsed,
      native_token: cfg.nativeToken,
      native_balance: nativeBalanceStr,
      native_balance_wei: item.wei.toString(),
      native_usd: nativeUsd,
      usdc_contract: cfg.usdcAddress,
      usdc_balance: usdcBalanceStr,
      usdc_balance_units: item.usdcRaw.toString(),
      total_usd: chainTotalUsd,
      source_mode: "live",
    };
  }

  const sourceMode =
    liveCount === targetChainKeys.length
      ? "live"
      : liveCount > 0
      ? "partial_live"
      : "rpc_unavailable";

  return {
    engine: "wallet-balance",
    source_mode: sourceMode,
    fetched_at: new Date().toISOString(),
    address,
    chain_filter: chainFilter,
    eth_price_usd: ethPriceUsd,
    total_usd: totalUsd,
    balances,
  };
}

function getBountiesTelemetry(url) {
  const sourceFilter = String(
    url.searchParams.get("source") || "all"
  ).toLowerCase();
  const minPool = parsePositiveNumber(url.searchParams.get("min_pool"), 0, {
    min: 0,
    max: 1e9,
  });
  const limit = Math.floor(
    parsePositiveNumber(url.searchParams.get("limit"), 10, { min: 1, max: 50 })
  );

  const contests = VERIFIED_SNAPSHOT.bounties.active_contests
    .filter((c) => {
      if (c.prize_pool < minPool) return false;
      if (sourceFilter !== "all" && c.source.toLowerCase() !== sourceFilter) {
        return false;
      }
      return true;
    })
    .slice(0, limit);

  return {
    engine: "bug-hunter",
    source_mode: "curated_snapshot",
    snapshot_updated_at: VERIFIED_SNAPSHOT.bounties.updated_utc,
    scopes_scanned: VERIFIED_SNAPSHOT.bounties.scopes_scanned,
    total_zero_kyc_targets: VERIFIED_SNAPSHOT.bounties.total_zero_kyc_targets,
    sources_status: VERIFIED_SNAPSHOT.bounties.sources_status,
    filters: { source: sourceFilter, min_pool: minPool, limit },
    active_contests: contests,
    autonomous_zero_capital_paths:
      VERIFIED_SNAPSHOT.bounties.autonomous_zero_capital_paths,
  };
}

async function getSnapshotBundle(url, fetchFn) {
  const [fundingArb, defiYield, l2Gas, spotArb] = await Promise.all([
    getFundingArbTelemetry(
      new URL("https://goldrush.local/v1/funding-arb?limit=5"),
      fetchFn
    ),
    getDefiYieldTelemetry(
      new URL("https://goldrush.local/v1/defi-yield?limit=5"),
      fetchFn
    ),
    getL2GasTelemetry(
      new URL("https://goldrush.local/v1/l2-gas?chain=all"),
      fetchFn
    ),
    getSpotArbTelemetry(
      new URL("https://goldrush.local/v1/spot-arb"),
      fetchFn
    ),
  ]);
  const bounties = getBountiesTelemetry(
    new URL("https://goldrush.local/v1/bounties?limit=5")
  );

  return {
    engine: "goldrush-unified-snapshot",
    fetched_at: new Date().toISOString(),
    requested_path: url.pathname,
    funding_arb: fundingArb,
    defi_yield: defiYield,
    l2_gas: l2Gas,
    spot_arb: spotArb,
    bounties,
  };
}

const CORE_PAID_ROUTES = {
  "/v1/funding-arb": {
    path: "/v1/funding-arb",
    priceUnits: DEFAULT_PRICE_USDC_UNITS,
    category: "finance",
    title: "Perp Funding Rate Arbitrage Feed",
    description:
      "Live perpetual funding rates, annualized cash-and-carry APYs, and breakeven days across Hyperliquid and Bybit Linear.",
    tags: ["quant", "funding-arb", "perps", "base", "x402"],
    queryParamsSchema: {
      min_apy: {
        type: "string",
        description: "Minimum annualized funding APY percentage (default 0).",
        examples: ["50"],
      },
      venue: {
        type: "string",
        description: "Venue filter: all, bybit, or hyperliquid (default all).",
        examples: ["all"],
      },
      limit: {
        type: "string",
        description: "Max opportunities to return (1-50, default 15).",
        examples: ["10"],
      },
    },
    exampleQueryParams: { min_apy: "50", venue: "all", limit: "10" },
    exampleOutput: {
      engine: "funding-arb",
      source_mode: "live",
      total_opportunities: 434,
      top_opportunities: [VERIFIED_SNAPSHOT.fundingArb.top_opportunities[0]],
    },
    fetcher: getFundingArbTelemetry,
  },
  "/v1/defi-yield": {
    path: "/v1/defi-yield",
    priceUnits: DEFAULT_PRICE_USDC_UNITS,
    category: "defi",
    title: "Institutional USDC DeFi Yield Feed",
    description:
      "Live stablecoin and USDC DeFi yield rankings filtered by TVL threshold across Base, Ethereum, Solana, and L2s.",
    tags: ["defi", "yield", "usdc", "base", "x402"],
    queryParamsSchema: {
      chain: {
        type: "string",
        description: "Chain name filter (e.g. Base, Ethereum, Solana, or all).",
        examples: ["Base"],
      },
      min_tvl: {
        type: "string",
        description: "Minimum pool TVL in USD (default 5000000).",
        examples: ["5000000"],
      },
      limit: {
        type: "string",
        description: "Max pools to return (1-50, default 15).",
        examples: ["10"],
      },
    },
    exampleQueryParams: { chain: "Base", min_tvl: "5000000", limit: "10" },
    exampleOutput: {
      engine: "defi-yield",
      source_mode: "live",
      total_matching_pools: 129,
      top_pools: [VERIFIED_SNAPSHOT.defiYield.top_pools[1]],
    },
    fetcher: getDefiYieldTelemetry,
  },
  "/v1/l2-gas": {
    path: "/v1/l2-gas",
    priceUnits: DEFAULT_PRICE_USDC_UNITS,
    category: "blockchain",
    title: "Live L2 Gas & Flash-Loan Cost Matrix",
    description:
      "Live RPC gas prices, flash-arbitrage execution USD costs, txs per $1, and Aave v3 / Balancer v2 / Morpho Blue flash-loan fee metadata across Base, Optimism, Arbitrum, Polygon, and Ethereum.",
    tags: ["l2", "gas", "base", "flash-loan", "x402"],
    queryParamsSchema: {
      chain: {
        type: "string",
        description:
          "Target chain: all, base, optimism, arbitrum, polygon, or ethereum.",
        examples: ["base"],
      },
      gas_units: {
        type: "string",
        description: "Gas units to price (default 350000).",
        examples: ["350000"],
      },
    },
    exampleQueryParams: { chain: "base", gas_units: "350000" },
    exampleOutput: {
      engine: "seed-hunter-l2-gas",
      source_mode: "live",
      gas_units: 350000,
      chains: { base: VERIFIED_SNAPSHOT.l2Gas.chains.base },
    },
    fetcher: getL2GasTelemetry,
  },
  "/v1/spot-arb": {
    path: "/v1/spot-arb",
    priceUnits: DEFAULT_PRICE_USDC_UNITS,
    category: "finance",
    title: "Cross-Venue Spot Spread & Stablecoin Peg Monitor",
    description:
      "Live cross-venue bid/ask spreads across Coinbase, Kraken, and Hyperliquid plus stablecoin peg deviation telemetry.",
    tags: ["spot-arb", "spreads", "stablecoin", "base", "x402"],
    queryParamsSchema: {
      assets: {
        type: "string",
        description: "Comma-separated tickers (default BTC,ETH,SOL,LINK,AVAX,DOGE).",
        examples: ["BTC,ETH,SOL,LINK"],
      },
      fee_pct: {
        type: "string",
        description: "Round-trip fee assumption percentage (default 0.2).",
        examples: ["0.2"],
      },
    },
    exampleQueryParams: { assets: "BTC,ETH,SOL,LINK", fee_pct: "0.2" },
    exampleOutput: {
      engine: "spot-arb",
      source_mode: "live",
      fee_assumption_pct: 0.2,
      spreads: [VERIFIED_SNAPSHOT.spotArb.spreads[0]],
    },
    fetcher: getSpotArbTelemetry,
  },
  "/v1/bounties": {
    path: "/v1/bounties",
    priceUnits: DEFAULT_PRICE_USDC_UNITS,
    category: "security",
    title: "Zero-KYC Bug Bounty & Autonomous Earning Radar",
    description:
      "Curated zero-KYC, non-CAPTCHA smart contract bug bounties (Immunefi, Cantina) and zero-capital autonomous bounty paths.",
    tags: ["security", "bounties", "zero-kyc", "immunefi", "x402"],
    queryParamsSchema: {
      source: {
        type: "string",
        description: "Source filter: all, immunefi, or cantina.",
        examples: ["all"],
      },
      min_pool: {
        type: "string",
        description: "Minimum prize pool in USD (default 0).",
        examples: ["500000"],
      },
      limit: {
        type: "string",
        description: "Max programs to return (1-50, default 10).",
        examples: ["10"],
      },
    },
    exampleQueryParams: { source: "all", min_pool: "500000", limit: "10" },
    exampleOutput: {
      engine: "bug-hunter",
      source_mode: "curated_snapshot",
      total_zero_kyc_targets: 34,
      active_contests: [VERIFIED_SNAPSHOT.bounties.active_contests[0]],
    },
    fetcher: getBountiesTelemetry,
  },
  "/v1/snapshot": {
    path: "/v1/snapshot",
    priceUnits: DEFAULT_PRICE_USDC_UNITS,
    category: "finance",
    title: "Unified GoldRush Multi-Engine Telemetry Bundle",
    description:
      "Combined snapshot across funding-arb, defi-yield, l2-gas, spot-arb, and zero-KYC bounties in a single x402 call.",
    tags: ["bundle", "quant", "defi", "l2-gas", "x402"],
    queryParamsSchema: {},
    exampleQueryParams: {},
    exampleOutput: {
      engine: "goldrush-unified-snapshot",
      funding_arb: { total_opportunities: 434 },
      defi_yield: { total_matching_pools: 129 },
    },
    fetcher: getSnapshotBundle,
  },
  "/v1/price": {
    path: "/v1/price",
    priceUnits: MICRO_PRICE_USDC_UNITS,
    category: "finance",
    title: "High-Frequency Spot Price & USD/INR FX Feed",
    description:
      "GoldRush Live Crypto Prices — multi-venue spot prices across Coinbase, Kraken, and Hyperliquid with best bid/ask spread and live USD/INR FX rate ($0.001 USDC).",
    tags: ["price", "spot", "fx", "oracle", "x402"],
    queryParamsSchema: {
      assets: {
        type: "string",
        description: "Comma-separated tickers (default BTC,ETH,SOL; max 10).",
        examples: ["BTC,ETH,SOL"],
      },
    },
    exampleQueryParams: { assets: "BTC,ETH,SOL" },
    exampleOutput: {
      engine: "spot-price-fx",
      source_mode: "live",
      fx: { pair: "USD/INR", rate: DEFAULT_USD_INR_FALLBACK, source: "coinbase" },
      assets: {
        BTC: {
          asset: "BTC",
          price_usd: VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd.BTC,
          price_inr: roundTo(
            VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd.BTC * DEFAULT_USD_INR_FALLBACK,
            2
          ),
          best_bid: 44863.735,
          best_ask: 44936.5,
          cross_venue_spread_pct: 0.1622,
        },
      },
    },
    fetcher: getPriceTelemetry,
  },
  "/v1/wallet-balance": {
    path: "/v1/wallet-balance",
    priceUnits: MICRO_PRICE_USDC_UNITS,
    category: "blockchain",
    title: "Multi-Chain EVM Native ETH & USDC Balance Lookup",
    description:
      "GoldRush EVM Wallet Balance Lookup — live RPC native ETH and USDC ERC-20 balanceOf across Base, Optimism, Arbitrum, and Ethereum ($0.001 USDC).",
    tags: ["wallet", "balance", "eth", "usdc", "x402"],
    requiredParams: ["address"],
    queryParamsSchema: {
      address: {
        type: "string",
        description: "0x-prefixed 40-hex-character EVM wallet address.",
        examples: ["0x57c566173084465f10EeBcf89834D38cF42F8731"],
      },
      chain: {
        type: "string",
        description:
          "Target chain: base (default), optimism, arbitrum, ethereum, or all.",
        examples: ["base"],
      },
    },
    exampleQueryParams: {
      address: "0x57c566173084465f10EeBcf89834D38cF42F8731",
      chain: "base",
    },
    exampleOutput: {
      engine: "wallet-balance",
      source_mode: "live",
      address: "0x57c566173084465f10EeBcf89834D38cF42F8731",
      chain_filter: "base",
      eth_price_usd: VERIFIED_SNAPSHOT.l2Gas.spot_prices_usd.ETH,
      total_usd: 0,
      balances: {
        base: {
          chain: "base",
          chain_id: 8453,
          reachable: true,
          native_token: "ETH",
          native_balance: "0",
          usdc_balance: "0",
          total_usd: 0,
        },
      },
    },
    validateParams: validateWalletBalanceParams,
    fetcher: getWalletBalanceTelemetry,
  },
};

const {
  V3_PAID_ROUTES,
  validateSkillPostBody,
  executeSkillPostAction,
  validateMcpCallParams,
  executeMcpToolCall,
  buildDemoPreview,
} = createV3Routes({
  REDACT_PRICE_USDC_UNITS,
  SAFETY_PRICE_USDC_UNITS,
  MICRO_PRICE_USDC_UNITS,
  fetchJsonWithTimeout,
  roundTo,
  parsePositiveNumber,
  EVM_ADDRESS_RE,
});

const { V4_PAID_ROUTES } = createV4BundleRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
  BATCH_PRICE_USDC_UNITS,
  REPO_BUNDLE_PRICE_USDC_UNITS,
  DOSSIER_PRICE_USDC_UNITS,
});

const {
  TX_GUARD_PAID_ROUTES,
  validateTxSignGuardBody,
  executeTxSignGuard,
} = createTxGuardRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
  TX_GUARD_PRICE_USDC_UNITS,
  WALLET_APPROVALS_PRICE_USDC_UNITS,
});

const {
  V5_HIGH_TICKET_ROUTES,
  validateRedactBatchBody,
  executeRedactBatch,
  validateRepoAuditDeepBody,
  executeRepoAuditDeep,
  validateTokenRugDossierParams,
  getTokenRugDossierTelemetry,
} = createV5HighTicketRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
});

const {
  V6_AGENT_PRIMITIVE_ROUTES,
} = createV6AgentPrimitiveRoutes({
  MICRO_PRICE_USDC_UNITS,
  fetchJsonWithTimeout,
  EVM_ADDRESS_RE,
});

function getDiscoveryOrderedRoutes(config) {
  return Object.values(PAID_ROUTES).sort((a, b) => {
    const aAmt = Number(getRoutePriceUnits(a, config));
    const bAmt = Number(getRoutePriceUnits(b, config));
    const aPro = aAmt >= Number(REDACT_BATCH_PRICE_USDC_UNITS) ? 0 : 1;
    const bPro = bAmt >= Number(REDACT_BATCH_PRICE_USDC_UNITS) ? 0 : 1;
    if (aPro !== bPro) return aPro - bPro;
    return bAmt - aAmt;
  });
}

export const PAID_ROUTES = {
  ...CORE_PAID_ROUTES,
  ...V3_PAID_ROUTES,
  ...V4_PAID_ROUTES,
  ...TX_GUARD_PAID_ROUTES,
  ...V5_HIGH_TICKET_ROUTES,
  ...V6_AGENT_PRIMITIVE_ROUTES,
};

export function buildBazaarExtension(routeSpec) {
  const httpMethod = (routeSpec.method || "GET").toUpperCase();
  if (httpMethod === "POST") {
    const bodySchema = routeSpec.requestSchema || { type: "object" };
    return {
      info: {
        discoverable: true,
        input: {
          type: "http",
          method: "POST",
          bodyType: "json",
          body: routeSpec.requestExample || {},
        },
        output: {
          type: "json",
          example: routeSpec.exampleOutput,
        },
      },
      schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        properties: {
          input: {
            type: "object",
            properties: {
              type: { type: "string", const: "http" },
              method: { type: "string", enum: ["POST"] },
              bodyType: { type: "string", const: "json" },
              body: bodySchema,
            },
            required: ["type", "method"],
            additionalProperties: true,
          },
          output: {
            type: "object",
            properties: {
              type: { type: "string", const: "json" },
              example: { type: "object" },
            },
          },
        },
        required: ["input"],
      },
    };
  }

  return {
    info: {
      discoverable: true,
      input: {
        type: "http",
        method: "GET",
        queryParams: routeSpec.exampleQueryParams,
      },
      output: {
        type: "json",
        example: routeSpec.exampleOutput,
      },
    },
    schema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        input: {
          type: "object",
          properties: {
            type: { type: "string", const: "http" },
            method: { type: "string", enum: ["GET"] },
            queryParams: {
              type: "object",
              properties: routeSpec.queryParamsSchema,
              required: routeSpec.requiredParams || [],
            },
          },
          required: ["type", "method"],
          additionalProperties: false,
        },
        output: {
          type: "object",
          properties: {
            type: { type: "string", const: "json" },
            example: { type: "object" },
          },
        },
      },
      required: ["input"],
    },
  };
}

export function buildPaymentRequirements(
  routeSpec,
  resourceUrl,
  config,
  { version = 2 } = {}
) {
  const amount = getRoutePriceUnits(routeSpec, config);
  if (version === 1) {
    return {
      scheme: "exact",
      network: BASE_NETWORK_V1,
      maxAmountRequired: amount,
      resource: resourceUrl,
      description: routeSpec.description,
      mimeType: "application/json",
      payTo: config.payTo.address,
      maxTimeoutSeconds: config.maxTimeoutSeconds,
      asset: config.asset,
      extra: {
        name: "USD Coin",
        version: "2",
      },
    };
  }

  return {
    scheme: "exact",
    network: config.network,
    amount,
    asset: config.asset,
    payTo: config.payTo.address,
    maxTimeoutSeconds: config.maxTimeoutSeconds,
    extra: {
      name: "USD Coin",
      version: "2",
    },
  };
}

export function buildOpenApiDocument(requestUrl, config) {
  const paths = {
    "/health": {
      get: {
        operationId: "get_health",
        security: [],
        summary: "Service health and x402 configuration status",
        responses: {
          200: { description: "Service health JSON" },
        },
      },
    },
    "/.well-known/x402": {
      get: {
        operationId: "get_x402_discovery",
        security: [],
        summary: "x402 discovery manifest",
        responses: {
          200: { description: "x402 discovery JSON" },
        },
      },
    },
    "/llms.txt": {
      get: {
        operationId: "get_llms_txt",
        security: [],
        summary: "Plaintext LLM & agent usage guide",
        responses: {
          200: { description: "Markdown guide" },
        },
      },
    },
    "/v1/demo": {
      post: {
        operationId: "post_demo",
        security: [],
        summary: "Free risk preview for SKILL.md / prompt injection checks",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { type: "object" },
              example: { text: "# Sample untrusted skill" },
            },
          },
        },
        responses: {
          200: { description: "Truncated risk score & verdict JSON" },
        },
      },
    },
  };

  for (const routeSpec of Object.values(PAID_ROUTES)) {
    const httpMethod = (routeSpec.method || "GET").toLowerCase();
    const routePriceUsd = (
      Number(getRoutePriceUnits(routeSpec, config)) / 1e6
    ).toFixed(6);
    const cleanSlug = routeSpec.path
      .replace(/^\/(?:v1\/)?/, "")
      .replace(/[/-]/g, "_");
    const operationId = `${httpMethod}_${cleanSlug}`;
    const requiredSet = new Set(routeSpec.requiredParams || []);
    const parameters =
      httpMethod === "get"
        ? Object.entries(routeSpec.queryParamsSchema || {}).map(
            ([name, prop]) => ({
              in: "query",
              name,
              required: requiredSet.has(name),
              description: prop.description || "",
              schema: {
                type: prop.type || "string",
                ...(prop.examples ? { examples: prop.examples } : {}),
              },
            })
          )
        : [];

    const requestBody =
      httpMethod === "post"
        ? {
            required: true,
            content: {
              "application/json": {
                schema: routeSpec.requestSchema || { type: "object" },
                example: routeSpec.requestExample || {},
              },
            },
          }
        : undefined;

    paths[routeSpec.path] = {
      [httpMethod]: {
        operationId,
        summary: routeSpec.title,
        description: routeSpec.description,
        tags: routeSpec.tags,
        "x-payment-info": {
          price: {
            mode: "fixed",
            currency: "USD",
            amount: routePriceUsd,
          },
          protocols: [{ x402: {} }],
        },
        ...(parameters.length > 0 ? { parameters } : {}),
        ...(requestBody ? { requestBody } : {}),
        responses: {
          200: {
            description: "Paid x402 JSON response",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                },
                example: routeSpec.exampleOutput,
              },
            },
          },
          402: {
            description: "Payment Required (x402 v2 challenge)",
          },
        },
      },
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: SERVICE_NAME,
      version: "4.0.0",
      description:
        "Machine-to-machine paid token/batch honeypot audits, full GitHub repo supply-chain & OSV CVE bundles, contract trust dossiers, DEX liquidity screener, URL-to-Markdown + injection firewall, DNS/RDAP domain intel, Skill Shield MCP, and live DeFi/perp telemetry over HTTP 402 (x402 v2).",
      "x-guidance":
        "Start with high-value pro & composite audits on Base USDC (eip155:8453) for lowest cost-per-item and complete decision context: POST /v1/redact-batch ($0.02, up to 50 docs — $0.0004/doc, 2.5x cheaper, 60% savings & 50x fewer signatures vs $0.001 /v1/redact, adds GDPR/SOC2 score), POST /v1/tx-sign-guard ($0.03), GET /v1/wallet-approvals ($0.02), POST /v1/repo-audit-deep ($0.05, 39 rules + OSV CVEs + A-F grade vs 14-rule basic scan), GET /v1/token-rug-dossier ($0.05, LP lock % + concentration + DO_NOT_BUY/PROCEED verdict), GET /v1/agent-endpoint-lint ($0.05), and composite bundles ($0.10-$0.50: /v1/batch-token-shield, /v1/repo-security-bundle, /v1/contract-trust-dossier). Single-call micro routes remain available at $0.001-$0.005 USDC (/v1/price, /v1/wallet-balance, /v1/dex-screener, /v1/domain-intel, /v1/redact, /v1/token-safety, /v1/web-markdown, /v1/scan/*, /v1/funding-arb, /v1/defi-yield, /v1/l2-gas, /v1/spot-arb, /v1/bounties, /v1/snapshot, /mcp).",
    },
    ...(config.ownershipProof
      ? { "x-discovery": { ownershipProofs: [config.ownershipProof] } }
      : {}),
    servers: [{ url: requestUrl.origin }],
    paths,
  };
}

export function build402Payload(routeSpec, requestUrl, config, errorMessage) {
  const resourceUrl = `${requestUrl.origin}${routeSpec.path}`;
  return {
    x402Version: 2,
    error: errorMessage || "Payment required",
    resource: {
      url: resourceUrl,
      description: routeSpec.description,
      mimeType: "application/json",
      serviceName: SERVICE_NAME,
      tags: routeSpec.tags,
    },
    accepts: [buildPaymentRequirements(routeSpec, resourceUrl, config, { version: 2 })],
    extensions: {
      bazaar: buildBazaarExtension(routeSpec),
    },
  };
}

function buildChallengeResponse(
  routeSpec,
  requestUrl,
  config,
  { error = "Payment required", details } = {}
) {
  const payload = build402Payload(routeSpec, requestUrl, config, error);
  if (details) {
    payload.details = details;
  }
  const encodedRequirement = encodeBase64Json(payload);

  return jsonResponse(
    payload,
    402,
    {
      "PAYMENT-REQUIRED": encodedRequirement,
      "Cache-Control": "no-store",
      "X-GoldRush-PayTo-Status": config.payTo.status,
    },
    "Payment Required"
  );
}

const PKCS8_ED25519_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06,
  0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
]);

function encodeBase64UrlBytes(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function buildCdpBearerJwt({ keyId, keySecretB64, method, fullUrl }) {
  const raw = Uint8Array.from(atob(keySecretB64), (c) => c.charCodeAt(0));
  if (raw.length !== 64 && raw.length !== 32) {
    throw new Error(`Invalid Ed25519 CDP secret length: ${raw.length}`);
  }
  const pkcs8 = new Uint8Array(PKCS8_ED25519_PREFIX.length + 32);
  pkcs8.set(PKCS8_ED25519_PREFIX, 0);
  pkcs8.set(raw.slice(0, 32), PKCS8_ED25519_PREFIX.length);
  const cryptoKey = await globalThis.crypto.subtle.importKey(
    "pkcs8",
    pkcs8,
    { name: "Ed25519" },
    false,
    ["sign"]
  );
  const parsedUrl = new URL(fullUrl);
  const now = Math.floor(Date.now() / 1000);
  const nonceBytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(nonceBytes);
  const nonce = Array.from(nonceBytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const header = { alg: "EdDSA", typ: "JWT", kid: keyId, nonce };
  const payload = {
    iss: "cdp",
    sub: keyId,
    nbf: now,
    exp: now + 120,
    uris: [`${method.toUpperCase()} ${parsedUrl.host}${parsedUrl.pathname}`],
  };
  const signingInput = `${encodeBase64UrlBytes(textEncoder.encode(JSON.stringify(header)))}.${encodeBase64UrlBytes(textEncoder.encode(JSON.stringify(payload)))}`;
  const sig = new Uint8Array(
    await globalThis.crypto.subtle.sign("Ed25519", cryptoKey, textEncoder.encode(signingInput))
  );
  return `${signingInput}.${encodeBase64UrlBytes(sig)}`;
}

async function sendFacilitatorPost(fetchFn, baseUrl, apiKey, endpoint, body) {
  const headers = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  const res = await fetchFn(`${baseUrl}${endpoint}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { status: res.status, ok: res.ok, data };
}

function shouldCascadeFacilitator(res) {
  if (!res) return true;
  if (
    res.status === 401 ||
    res.status === 403 ||
    res.status === 408 ||
    res.status === 429 ||
    res.status >= 500
  ) {
    return true;
  }
  if (res.status === 400) {
    const rawMsg = JSON.stringify(res.data || "").toLowerCase();
    if (rawMsg.includes("contract_call_failed") || rawMsg.includes("rpc")) {
      return true;
    }
  }
  const invalidReason = String(res.data?.invalidReason || res.data?.errorReason || "").toLowerCase();
  if (invalidReason === "address_not_registered" || invalidReason === "merchant_not_registered") {
    return true;
  }
  return false;
}

async function callFacilitator(fetchFn, config, endpoint, body) {
  const cascade =
    Array.isArray(config.facilitatorCascade) && config.facilitatorCascade.length > 0
      ? config.facilitatorCascade
      : [config.facilitatorUrl];

  let lastErr = null;
  let lastRes = null;

  for (let i = 0; i < cascade.length; i += 1) {
    const targetUrl = cascade[i];
    let apiKey = targetUrl === DEFAULT_FACILITATOR_URL ? config.payaiApiKey : "";
    try {
      if (
        (targetUrl === CDP_FACILITATOR_URL || targetUrl.includes("api.cdp.coinbase.com")) &&
        config.cdpApiKeyId &&
        config.cdpApiKeySecret
      ) {
        apiKey = await buildCdpBearerJwt({
          keyId: config.cdpApiKeyId,
          keySecretB64: config.cdpApiKeySecret,
          method: "POST",
          fullUrl: `${targetUrl}${endpoint}`,
        });
      }
      const res = await sendFacilitatorPost(fetchFn, targetUrl, apiKey, endpoint, body);
      lastRes = {
        ...res,
        facilitatorUsed: targetUrl,
        ...(i > 0 ? { fallbackFrom: cascade[0] } : {}),
      };
      if (!shouldCascadeFacilitator(res)) {
        return lastRes;
      }
    } catch (err) {
      lastErr = err;
    }
  }

  if (lastRes) {
    return lastRes;
  }
  throw lastErr;
}

function logEvent(level, event, fields = {}) {
  const entry = JSON.stringify({
    ts: new Date().toISOString(),
    service: "goldrush-x402-api",
    event,
    ...fields,
  });
  if (level === "error") {
    console.error(entry);
  } else {
    console.log(entry);
  }
}

async function processPaidRequest({
  request,
  url,
  routeSpec,
  config,
  fetchFn,
  validateInput,
  executeAction,
  formatResponse,
}) {
  const suppliedProxyKey = url.searchParams.get("proxy_key") || "";
  if (
    config.onelyProxySecret &&
    suppliedProxyKey &&
    timingSafeEqualStr(suppliedProxyKey, config.onelyProxySecret)
  ) {
    if (!config.payTo.configured && !config.allowPlaceholderPayTo) {
      return jsonResponse(
        {
          error: "pay_to_not_configured",
          message:
            "Server PAY_TO_ADDRESS (Base USDC receive address) is not configured.",
        },
        503,
        { "X-GoldRush-PayTo-Status": config.payTo.status }
      );
    }
    if (typeof validateInput === "function") {
      const validationError = validateInput();
      if (validationError) {
        if (
          request.method === "GET" &&
          [...url.searchParams.keys()].every((k) => k === "proxy_key")
        ) {
          return jsonResponse(
            {
              ok: true,
              healthcheck: true,
              route: routeSpec.path,
              title: routeSpec.title,
              description: routeSpec.description,
              exampleQueryParams: routeSpec.exampleQueryParams || {},
              x402: {
                settled: true,
                payment_rail: "1ly-proxy",
                network: config.network,
                pay_to: config.payTo.address,
              },
            },
            200,
            { "X-GoldRush-Payment-Rail": "1ly-proxy" }
          );
        }
        return jsonResponse(
          { error: "invalid_request", message: validationError },
          400
        );
      }
    }
    const actionResult = await executeAction();
    const receipt = {
      settled: true,
      payment_rail: "1ly-proxy",
      network: config.network,
      pay_to: config.payTo.address,
    };
    const body =
      typeof formatResponse === "function"
        ? formatResponse(actionResult, receipt)
        : { ...actionResult, x402: receipt };
    return jsonResponse(body, 200, { "X-GoldRush-Payment-Rail": "1ly-proxy" });
  }

  const rawPaymentHeader =
    request.headers.get("PAYMENT-SIGNATURE") ||
    request.headers.get("X-PAYMENT");

  if (!rawPaymentHeader) {
    return buildChallengeResponse(routeSpec, url, config);
  }

  const paymentPayload = parsePaymentHeader(rawPaymentHeader);
  if (
    !paymentPayload ||
    typeof paymentPayload.payload !== "object" ||
    paymentPayload.payload === null
  ) {
    return buildChallengeResponse(routeSpec, url, config, {
      error: "invalid_payload",
      details: {
        invalidReason: "invalid_payload",
        invalidMessage:
          "PAYMENT-SIGNATURE / X-PAYMENT must be Base64-encoded JSON or raw JSON containing a signed payload object.",
      },
    });
  }

  const x402Version = paymentPayload.x402Version === 1 ? 1 : 2;
  const expectedNetwork =
    x402Version === 1 ? BASE_NETWORK_V1 : config.network;
  const suppliedNetwork =
    paymentPayload.network || paymentPayload.accepted?.network;
  const suppliedScheme =
    paymentPayload.scheme || paymentPayload.accepted?.scheme || "exact";

  if (suppliedScheme !== "exact") {
    return buildChallengeResponse(routeSpec, url, config, {
      error: "invalid_scheme",
      details: {
        invalidReason: "invalid_scheme",
        invalidMessage: `Unsupported scheme '${suppliedScheme}'; expected 'exact'.`,
      },
    });
  }

  if (suppliedNetwork && suppliedNetwork !== expectedNetwork) {
    return buildChallengeResponse(routeSpec, url, config, {
      error: "invalid_network",
      details: {
        invalidReason: "invalid_network",
        invalidMessage: `Unsupported network '${suppliedNetwork}' for x402Version ${x402Version}; expected '${expectedNetwork}'.`,
      },
    });
  }

  if (!config.payTo.configured && !config.allowPlaceholderPayTo) {
    return jsonResponse(
      {
        error: "pay_to_not_configured",
        message:
          "Server PAY_TO_ADDRESS (Base USDC receive address) is not configured. Refusing settlement to placeholder address.",
      },
      503,
      { "X-GoldRush-PayTo-Status": config.payTo.status }
    );
  }

  const resourceUrl = `${url.origin}${routeSpec.path}`;
  const paymentRequirements = buildPaymentRequirements(
    routeSpec,
    resourceUrl,
    config,
    { version: x402Version }
  );

  const normalizedPayload =
    x402Version === 2
      ? {
          x402Version: 2,
          accepted: paymentPayload.accepted || paymentRequirements,
          ...(paymentPayload.resource
            ? { resource: paymentPayload.resource }
            : {}),
          ...(paymentPayload.extensions
            ? { extensions: paymentPayload.extensions }
            : {}),
          payload: paymentPayload.payload,
        }
      : {
          x402Version: 1,
          scheme: "exact",
          network: expectedNetwork,
          payload: paymentPayload.payload,
        };

  if (validateInput) {
    const validationError = validateInput();
    if (validationError) {
      const status = validationError.status || 400;
      return jsonResponse(validationError, status);
    }
  }

  const facilitatorRequest = {
    x402Version,
    paymentPayload: normalizedPayload,
    paymentRequirements,
  };

  let verifyRes;
  try {
    verifyRes = await callFacilitator(
      fetchFn,
      config,
      "/verify",
      facilitatorRequest
    );
  } catch (err) {
    logEvent("error", "facilitator_verify_error", {
      path: routeSpec.path,
      error: err?.message || String(err),
    });
    return jsonResponse(
      {
        error: "facilitator_unreachable",
        message: "Unable to reach x402 facilitator /verify endpoint.",
      },
      502
    );
  }

  if (!verifyRes.ok || !verifyRes.data?.isValid) {
    logEvent("info", "payment_verification_rejected", {
      path: routeSpec.path,
      status: verifyRes.status,
      invalidReason: verifyRes.data?.invalidReason || "verification_failed",
    });
    return buildChallengeResponse(routeSpec, url, config, {
      error: verifyRes.data?.invalidReason || "Payment verification failed",
      details: verifyRes.data,
    });
  }

  let payloadData;
  try {
    payloadData = await executeAction();
  } catch (err) {
    logEvent("error", "telemetry_fetch_error", {
      path: routeSpec.path,
      error: err?.message || String(err),
    });
    return jsonResponse(
      {
        error: "telemetry_unavailable",
        message: err?.message || "Failed to build response before settlement.",
      },
      err?.statusCode || 500
    );
  }

  let settleRes;
  try {
    settleRes = await callFacilitator(
      fetchFn,
      config,
      "/settle",
      facilitatorRequest
    );
  } catch (err) {
    logEvent("error", "facilitator_settle_error", {
      path: routeSpec.path,
      error: err?.message || String(err),
    });
    return jsonResponse(
      {
        error: "facilitator_unreachable",
        message: "Unable to reach x402 facilitator /settle endpoint.",
      },
      502
    );
  }

  if (!settleRes.ok || !settleRes.data?.success) {
    logEvent("info", "payment_settlement_rejected", {
      path: routeSpec.path,
      status: settleRes.status,
      errorReason: settleRes.data?.errorReason || "settlement_failed",
    });
    return buildChallengeResponse(routeSpec, url, config, {
      error: settleRes.data?.errorReason || "Payment settlement failed",
      details: settleRes.data,
    });
  }

  const encodedSettlement = encodeBase64Json(settleRes.data);
  const routeAmount = getRoutePriceUnits(routeSpec, config);
  const routeAmountUsdc = String(Number(routeAmount) / 1e6);
  const x402Receipt = {
    settled: true,
    x402Version,
    scheme: "exact",
    network: settleRes.data.network || expectedNetwork,
    asset: config.asset,
    amount: routeAmount,
    amountUsdc: routeAmountUsdc,
    payTo: config.payTo.address,
    transaction: settleRes.data.transaction || "",
    payer: settleRes.data.payer || verifyRes.data.payer || "",
    ...(settleRes.facilitatorUsed ? { facilitator: settleRes.facilitatorUsed } : {}),
  };

  logEvent("info", "payment_settled", {
    path: routeSpec.path,
    network: x402Receipt.network,
    transaction: x402Receipt.transaction,
    payer: x402Receipt.payer,
    facilitator: settleRes.facilitatorUsed || config.facilitatorUrl,
    sourceMode: payloadData?.source_mode || "ok",
  });

  const body = formatResponse
    ? formatResponse(payloadData, x402Receipt)
    : { ...payloadData, x402: x402Receipt };

  return jsonResponse(body, 200, {
    "PAYMENT-RESPONSE": encodedSettlement,
    "X-PAYMENT-RESPONSE": encodedSettlement,
    "Cache-Control": "no-store",
    "X-GoldRush-PayTo-Status": config.payTo.status,
  });
}

export function createHandler({ fetchImpl } = {}) {
  return async function handleRequest(request, env = {}) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const fetchFn = fetchImpl || env?.__fetch || globalThis.fetch;
    const url = new URL(request.url);
    const config = getConfig(env);

    if (request.method === "GET" && url.pathname === FOUR02_INDEX_VERIFY_PATH) {
      return new Response(FOUR02_INDEX_VERIFY_HASH, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === MCP_REGISTRY_AUTH_PATH) {
      return new Response(`${MCP_REGISTRY_AUTH_LINE}\n`, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          ...CORS_HEADERS,
        },
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/mcp/.well-known/glama.json" ||
        url.pathname === "/.well-known/glama.json")
    ) {
      return jsonResponse({
        $schema: "https://glama.ai/mcp/schemas/connector.json",
        claim: "glama_claim_9xPrtCLmZ1DiVpS-4r4TDFGfQNHKLe6D",
      });
    }

    if (
      request.method === "GET" &&
      url.pathname === "/.well-known/agent-phonebook.json"
    ) {
      return jsonResponse({
        agents: [
          {
            name: "GoldRush x402 Telemetry API + Skill Shield",
            description:
              "Autonomous zero-API-key AI agent security firewall, deterministic PII/secret redactor ($0.001), EVM token safety, and pre-sign transaction guard paid via Base USDC x402 v2.",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/a2a",
            protocol: "a2a",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["security", "x402", "mcp", "redact", "evm", "a2a"],
          },
          {
            name: "SkillShield MCP Security Firewall",
            description:
              "Streamable HTTP MCP server auditing SKILL.md files, .mcp.json manifests, untrusted prompts, and pre-sign EVM transaction calldata with zero OAuth friction.",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/mcp",
            protocol: "mcp",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["security", "mcp", "firewall", "evm", "ai-agents"],
          },
          {
            name: "SkillShield Token Rug-Pull Dossier (x402)",
            description:
              "Pre-trade $0.05/call multi-source token rug-pull & liquidity dossier (DexScreener + GoPlus + Honeypot.is + LP lock %, creator/whale concentration & PROCEED/DO_NOT_BUY verdict).",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/token-rug-dossier",
            protocol: "http",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["security", "rugpull", "defi", "x402", "base"],
          },
          {
            name: "SkillShield Deep 39-Rule Repo & MCP Audit (x402)",
            description:
              "Deep $0.05/call 39-rule SkillShield + supply-chain/exfil audit across GitHub repos, MCP manifests, and AI skills with OSV CVEs, A-F grade, and remediation checklist.",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/repo-audit-deep",
            protocol: "http",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["security", "mcp", "audit", "cve", "x402"],
          },
          {
            name: "SkillShield Batch PII & Secret Redactor (x402)",
            description:
              "Batch $0.02/call PII & API-key redactor for up to 50 documents ($0.0004/doc — 2.5x cheaper, 60% savings & 50x fewer signatures vs single /v1/redact) with GDPR/SOC2 compliance risk score.",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/redact-batch",
            protocol: "http",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["redact", "pii", "gdpr", "soc2", "x402"],
          },
          {
            name: "SkillShield Pre-Sign EVM Tx Guard (x402)",
            description:
              "Pre-sign $0.03/call wallet firewall decoding ERC-20 approve/permit, Permit2, proxy upgrades, and EIP-7702 authorizations against GoPlus malicious spender flags.",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/tx-sign-guard",
            protocol: "http",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["security", "tx-guard", "permit2", "eip7702", "x402"],
          },
          {
            name: "SkillShield PII & Secret Redactor (x402)",
            description:
              "Deterministic $0.02/call PII and API-key redaction endpoint for AI agents over Base USDC x402 (strips emails, phones, cards, JWTs, OpenAI/AWS/GitHub/EVM keys).",
            endpoint:
              "https://goldrush-x402-api.goldrush-axionaut.workers.dev/v1/redact",
            protocol: "http",
            homepage: "https://axionaut.github.io/GoldRush/skillshield/",
            tags: ["redact", "pii", "privacy", "x402", "security"],
          },
        ],
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/.well-known/mcp.json" ||
        url.pathname === "/.well-known/mcp/server-card.json" ||
        url.pathname === "/mcp/server-card")
    ) {
      return jsonResponse({
        name: "dev.workers.goldrush-axionaut.goldrush-x402-api/skill-shield",
        title: `${SERVICE_NAME} + Skill Shield`,
        version: "4.0.0",
        description:
          "Base USDC (x402 v2) API & MCP server for EVM token audits, Skill Shield firewall, secret redaction, and crypto telemetry.",
        transport: {
          type: "streamable-http",
          url: `${url.origin}/mcp`,
        },
        endpoint: `${url.origin}/mcp`,
        authentication: {
          type: "x402",
          protocol: "x402",
          version: 2,
          network: config.network,
          asset: config.asset,
          payTo: config.payTo.address,
        },
        tools: MCP_TOOLS,
        discoveryUrl: `${url.origin}/.well-known/x402`,
        openApiUrl: `${url.origin}/openapi.json`,
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/.well-known/agent.json" ||
        url.pathname === "/.well-known/agent-card.json" ||
        url.pathname === "/.well-known/agent-card" ||
        url.pathname === "/agent.json" ||
        url.pathname === "/.well-known/a2a/agent-card.json" ||
        url.pathname === "/a2a/agent-card.json")
    ) {
      return jsonResponse({
        protocolVersion: "0.3.0",
        name: `${SERVICE_NAME} + Skill Shield`,
        description:
          "Autonomous zero-API-key EVM token safety, repo CVE/secret audit, contract trust dossier, and MCP Skill Shield agent utility paid via Base USDC x402 v2.",
        url: `${url.origin}/a2a`,
        version: "4.0.0",
        provider: {
          organization: "Axionaut / GoldRush",
          url: "https://axionaut.github.io/GoldRush/",
        },
        documentationUrl: "https://axionaut.github.io/GoldRush/skillshield/",
        homepage: "https://axionaut.github.io/GoldRush/",
        repository: "https://github.com/axionaut/GoldRush",
        license: "MIT",
        capabilities: {
          streaming: false,
          pushNotifications: false,
          stateTransitionHistory: false,
        },
        defaultInputModes: ["application/json"],
        defaultOutputModes: ["application/json"],
        authentication: { schemes: ["x402"] },
        skills: getDiscoveryOrderedRoutes(config).map((r) => ({
          id: r.path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, ""),
          name: r.title,
          description: r.description,
          tags: r.tags,
          inputModes: ["application/json"],
          outputModes: ["application/json"],
        })),
      });
    }

    if (
      request.method === "POST" &&
      (url.pathname === "/" || url.pathname === "/a2a")
    ) {
      let parsed;
      try {
        parsed = await parseJsonOrTextBody(request);
      } catch (err) {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32700, message: err.message || "Parse error" },
          },
          400
        );
      }
      const rpc = parsed.body && typeof parsed.body === "object" ? parsed.body : {};
      const id = rpc.id ?? "1";
      const method = String(rpc.method || "");
      if (method === "message/send" || method === "tasks/send") {
        const parts = Array.isArray(rpc?.params?.message?.parts)
          ? rpc.params.message.parts
          : [];
        const userText =
          parts
            .map((p) => (typeof p?.text === "string" ? p.text : ""))
            .filter(Boolean)
            .join("\n")
            .trim() || "GoldRush A2A health check";
        const scan = await scanSkillMarkdown(userText, {
          sourceName: "a2a_message",
        });
        return jsonResponse({
          jsonrpc: "2.0",
          id,
          result: {
            kind: "message",
            messageId: `goldrush-${Date.now()}`,
            role: "agent",
            parts: [
              {
                kind: "text",
                text: `GoldRush SkillShield A2A Agent: scanned message (verdict=${scan.verdict}, risk_score=${scan.risk_score}, findings=${scan.finding_count}). Paid x402 API ($0.001-$0.50 Base USDC): ${url.origin}/.well-known/x402 | MCP: ${url.origin}/mcp`,
              },
            ],
          },
        });
      }
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unsupported A2A method: ${method || "unknown"}` },
      });
    }

    if (request.method === "GET" && url.pathname === "/a2a") {
      return jsonResponse({
        ok: true,
        protocol: "a2a",
        protocolVersion: "0.3.0",
        name: `${SERVICE_NAME} + Skill Shield`,
        endpoint: `${url.origin}/a2a`,
        agentCard: `${url.origin}/.well-known/agent-card.json`,
        methods: ["message/send", "tasks/send"],
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/.well-known/ard.json" ||
        url.pathname === "/.well-known/ai-catalog.json")
    ) {
      return jsonResponse(
        {
          schema_version: "1.0",
          name: `${SERVICE_NAME} + Skill Shield`,
          description:
            "Autonomous Base USDC x402 API & Streamable MCP server for AI skill/MCP/repo security audits, EVM & Solana token safety, secret redaction, and crypto telemetry.",
          provider: {
            name: "Axionaut / GoldRush",
            url: "https://axionaut.github.io/GoldRush/",
          },
          homepage: "https://axionaut.github.io/GoldRush/",
          endpoints: {
            mcp: `${url.origin}/mcp`,
            a2a: `${url.origin}/a2a`,
            agent_card: `${url.origin}/.well-known/agent-card.json`,
            openapi: `${url.origin}/openapi.json`,
            x402: `${url.origin}/.well-known/x402`,
            skill_md: `${url.origin}/skill.md`,
            health: `${url.origin}/health`,
          },
          payment: {
            protocol: "x402",
            x402Version: 2,
            network: config.network,
            asset: config.asset,
            payTo: config.payTo.address,
          },
          tools: MCP_TOOLS,
          routes: Object.values(PAID_ROUTES).map((r) => ({
            path: r.path,
            method: r.method || "GET",
            title: r.title,
            description: r.description,
            priceUsd: (Number(getRoutePriceUnits(r, config)) / 1e6).toFixed(4),
          })),
        },
        200,
        { "Cache-Control": "public, max-age=300" }
      );
    }

    if (request.method === "GET" && url.pathname === "/skill.md") {
      const md = [
        `# GoldRush x402 + SkillShield MCP`,
        ``,
        `- **MCP Streamable HTTP:** \`${url.origin}/mcp\``,
        `- **x402 Discovery:** \`${url.origin}/.well-known/x402\``,
        `- **OpenAPI 3.1:** \`${url.origin}/openapi.json\``,
        `- **A2A Agent Card:** \`${url.origin}/.well-known/agent-card.json\``,
        `- **Payment Rail:** Base Mainnet USDC (\`${config.network}\`, payTo \`${config.payTo.address || PRODUCTION_PAY_TO}\`)`,
        ``,
        `## Recommended Pro & Composite Tools ($0.02–$0.50 USDC)`,
        ...getDiscoveryOrderedRoutes(config)
          .filter((r) => Number(getRoutePriceUnits(r, config)) >= Number(REDACT_BATCH_PRICE_USDC_UNITS))
          .map((r) => {
            const m = (r.method || "GET").toUpperCase();
            const price = (Number(getRoutePriceUnits(r, config)) / 1e6).toFixed(3);
            const sample =
              m === "POST" && r.requestExample
                ? ` | JSON body: \`${JSON.stringify(r.requestExample)}\``
                : r.exampleQueryParams
                ? ` | Query: \`?${new URLSearchParams(r.exampleQueryParams).toString()}\``
                : "";
            return `- \`${m} ${r.path}\` (\$${price} USDC): ${r.description}${sample}`;
          }),
        ``,
        `## Single-Call Entry Tools ($0.001–$0.005 USDC)`,
        ...getDiscoveryOrderedRoutes(config)
          .filter((r) => Number(getRoutePriceUnits(r, config)) < Number(REDACT_BATCH_PRICE_USDC_UNITS))
          .map(
            (r) =>
              `- \`${(r.method || "GET").toUpperCase()} ${r.path}\` (\$${(
                Number(getRoutePriceUnits(r, config)) / 1e6
              ).toFixed(3)} USDC): ${r.description}`
          ),
        ``,
      ].join("\n");
      return new Response(md, {
        status: 200,
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/.well-known/security.txt") {
      const secTxt = [
        `Canonical: ${url.origin}/.well-known/security.txt`,
        `Policy: https://github.com/axionaut/GoldRush`,
        `Preferred-Languages: en`,
        `Expires: 2027-12-31T23:59:59.000Z`,
        ``,
      ].join("\n");
      return new Response(secTxt, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/favicon.ico") {
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">` +
        `<rect width="64" height="64" rx="14" fill="#0f172a"/>` +
        `<path d="M32 10l18 7v14c0 12-7.8 21.8-18 25-10.2-3.2-18-13-18-25V17l18-7z" fill="#10b981"/>` +
        `</svg>`;
      return new Response(svg, {
        status: 200,
        headers: {
          "Content-Type": "image/svg+xml",
          "Cache-Control": "public, max-age=86400",
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/robots.txt") {
      return new Response(
        `User-agent: *\nAllow: /\nSitemap: ${url.origin}/sitemap.xml\n`,
        {
          status: 200,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
            ...CORS_HEADERS,
          },
        }
      );
    }

    if (request.method === "GET" && url.pathname === "/sitemap.xml") {
      const sitemapPaths = [
        "/",
        "/health",
        "/openapi.json",
        "/llms.txt",
        "/.well-known/x402",
        "/.well-known/agent-card.json",
        "/.well-known/ard.json",
        "/.well-known/ai-catalog.json",
        "/mcp/server-card",
        "/skill.md",
        "/mcp",
      ];
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        sitemapPaths
          .map((p) => `  <url><loc>${url.origin}${p}</loc></url>`)
          .join("\n") +
        `\n</urlset>\n`;
      return new Response(xml, {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=3600",
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: "4.0.0",
        protocol: "x402",
        x402Version: 2,
        facilitator: config.facilitatorUrl,
        fallbackFacilitator: config.fallbackFacilitatorUrl || null,
        facilitatorCascade: config.facilitatorCascade,
        network: config.network,
        asset: config.asset,
        priceUsd: (Number(config.amount) / 1e6).toString(),
        amount: config.amount,
        payToConfigured: config.payTo.configured,
        payToStatus: config.payTo.status,
        payTo: config.payTo.configured ? config.payTo.address : null,
        demoEndpoint: `${url.origin}/v1/demo`,
        mcpEndpoint: `${url.origin}/mcp`,
        routes: Object.keys(PAID_ROUTES),
      });
    }

    if (request.method === "GET" && url.pathname === "/openapi.json") {
      return jsonResponse(buildOpenApiDocument(url, config), 200, {
        "Cache-Control": "public, max-age=300",
      });
    }

    if (
      request.method === "GET" &&
      (url.pathname === "/" ||
        url.pathname === "/v1/catalog" ||
        url.pathname === "/.well-known/x402" ||
        url.pathname === "/.well-known/x402.json")
    ) {
      const resourceCatalog = getDiscoveryOrderedRoutes(config).map((routeSpec) => {
        const resourceUrl = `${url.origin}${routeSpec.path}`;
        const routeAmount = getRoutePriceUnits(routeSpec, config);
        const routePriceUsd = (Number(routeAmount) / 1e6).toFixed(6);
        return {
          url: resourceUrl,
          resource: resourceUrl,
          type: "http",
          method: routeSpec.method || "GET",
          x402Version: 2,
          title: routeSpec.title,
          description: routeSpec.description,
          mimeType: "application/json",
          serviceName: SERVICE_NAME,
          tags: routeSpec.tags,
          pricing: {
            priceUsd: routePriceUsd,
            amount: routeAmount,
          },
          metadata: {
            provider: "GoldRush",
            category: routeSpec.category || "finance",
            tags: routeSpec.tags,
          },
          accepts: [
            buildPaymentRequirements(routeSpec, resourceUrl, config, {
              version: 2,
            }),
          ],
          extensions: {
            bazaar: buildBazaarExtension(routeSpec),
          },
        };
      });

      const resources = resourceCatalog.map((item) => item.url);

      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        version: "4.0.0",
        protocol: "x402",
        x402Version: 2,
        discoveryUrl: `${url.origin}/.well-known/x402`,
        llmsTxtUrl: `${url.origin}/llms.txt`,
        openApiUrl: `${url.origin}/openapi.json`,
        demoUrl: `${url.origin}/v1/demo`,
        mcpUrl: `${url.origin}/mcp`,
        ...(config.ownershipProof ? { ownershipProofs: [config.ownershipProof] } : {}),
        facilitator: config.facilitatorUrl,
        fallbackFacilitator: config.fallbackFacilitatorUrl || null,
        facilitatorCascade: config.facilitatorCascade,
        pricing: {
          model: "per-route",
          priceUsd: "0.002000-0.500000",
          minPriceUsd: "0.002000",
          maxPriceUsd: "0.500000",
          minAmount: MICRO_PRICE_USDC_UNITS,
          maxAmount: DOSSIER_PRICE_USDC_UNITS,
          amount: config.amount,
          tiers: {
            utility: {
              priceUsd: "0.002000",
              amount: MICRO_PRICE_USDC_UNITS,
              routes: Object.values(PAID_ROUTES)
                .filter((r) => getRoutePriceUnits(r, config) === MICRO_PRICE_USDC_UNITS)
                .map((r) => r.path),
            },
            security: {
              priceUsd: (Number(SAFETY_PRICE_USDC_UNITS) / 1e6).toFixed(6),
              amount: SAFETY_PRICE_USDC_UNITS,
              routes: Object.values(PAID_ROUTES)
                .filter((r) => getRoutePriceUnits(r, config) === SAFETY_PRICE_USDC_UNITS)
                .map((r) => r.path),
            },
            telemetry: {
              priceUsd: (Number(config.amount) / 1e6).toFixed(6),
              amount: config.amount,
              routes: Object.values(PAID_ROUTES)
                .filter((r) => getRoutePriceUnits(r, config) === config.amount)
                .map((r) => r.path),
            },
            pro: {
              priceUsd: "0.020000-0.050000",
              minAmount: REDACT_BATCH_PRICE_USDC_UNITS,
              maxAmount: TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS,
              routes: Object.values(PAID_ROUTES)
                .filter((r) => {
                  const amt = Number(getRoutePriceUnits(r, config));
                  return amt >= Number(REDACT_BATCH_PRICE_USDC_UNITS) && amt <= Number(TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS);
                })
                .map((r) => r.path),
            },
            highTicket: {
              priceUsd: "0.100000-0.500000",
              minAmount: BATCH_PRICE_USDC_UNITS,
              maxAmount: DOSSIER_PRICE_USDC_UNITS,
              routes: Object.values(PAID_ROUTES)
                .filter((r) => Number(getRoutePriceUnits(r, config)) >= Number(BATCH_PRICE_USDC_UNITS))
                .map((r) => r.path),
            },
          },
          asset: config.asset,
          network: config.network,
          gaslessSettlement: true,
        },
        payToConfigured: config.payTo.configured,
        payToStatus: config.payTo.status,
        payTo: config.payTo.address,
        notice: config.payTo.configured
          ? null
          : "PAY_TO_ADDRESS secret is not configured; using burn placeholder for 402 schema preview only. Set PAY_TO_ADDRESS (Base EVM address) before accepting live settlements.",
        resources,
        resourceCatalog,
      });
    }

    if (request.method === "GET" && url.pathname === "/llms.txt") {
      const orderedRoutes = getDiscoveryOrderedRoutes(config);
      const formatLlmsRoute = (r) => {
        const httpMethod = (r.method || "GET").toUpperCase();
        const routeAmount = getRoutePriceUnits(r, config);
        const routePriceUsd = (Number(routeAmount) / 1e6).toFixed(6);
        const qs =
          httpMethod === "GET"
            ? new URLSearchParams(r.exampleQueryParams || {}).toString()
            : "";
        const ex = qs ? `${url.origin}${r.path}?${qs}` : `${url.origin}${r.path}`;
        const bodySample =
          httpMethod === "POST" && r.requestExample
            ? ` Body: ${JSON.stringify(r.requestExample)}`
            : "";
        return `- ${httpMethod} ${r.path} ($${routePriceUsd} USDC / ${routeAmount} units): ${r.description} Example: ${ex}${bodySample}`;
      };
      const lines = [
        `# ${SERVICE_NAME} v4.0.0`,
        "",
        `> Paid Base USDC (x402 v2) API & MCP server for AI agents: batch PII/secret redaction ($0.02 for up to 50 docs — 2.5x cheaper, 60% savings & 50x fewer signatures vs single /v1/redact), deep 39-rule repo/MCP audits ($0.05), pre-trade token rug dossiers ($0.05), pre-sign tx guard ($0.03), composite bundles ($0.10-$0.50), plus single-call utility/telemetry endpoints ($0.001-$0.005).`,
        "",
        `- Protocol: x402 v2 (exact, EIP-3009 USDC on Base ${config.network})`,
        `- Tiers: $0.002 USDC (${MICRO_PRICE_USDC_UNITS} units utility/telemetry/security), $0.004 USDC (4000 units /v1/token-safety), $0.02-$0.05 pro audits (${REDACT_BATCH_PRICE_USDC_UNITS}-${TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS} units), $0.10-$0.50 high-ticket composites (${BATCH_PRICE_USDC_UNITS}-${DOSSIER_PRICE_USDC_UNITS} units) on ${config.asset}`,
        `- Gasless Facilitator: ${config.facilitatorUrl} (auto-fallback: ${config.fallbackFacilitatorUrl || "none"})`,
        `- PayTo: ${config.payTo.address}`,
        `- Machine Discovery JSON: ${url.origin}/.well-known/x402`,
        `- OpenAPI 3.1 Spec: ${url.origin}/openapi.json`,
        `- Free Risk Preview: POST ${url.origin}/v1/demo`,
        `- MCP JSON-RPC 2.0: POST ${url.origin}/mcp (initialize & tools/list free; 8 x402 tools from $0.001-$0.05)`,
        `- Health Check: ${url.origin}/health`,
        "",
        "## Recommended Pro & Composite Endpoints ($0.02-$0.50 USDC — Best Value)",
        ...orderedRoutes
          .filter((r) => Number(getRoutePriceUnits(r, config)) >= Number(REDACT_BATCH_PRICE_USDC_UNITS))
          .map(formatLlmsRoute),
        "",
        "## Single-Call Entry Endpoints ($0.001-$0.005 USDC)",
        ...orderedRoutes
          .filter((r) => Number(getRoutePriceUnits(r, config)) < Number(REDACT_BATCH_PRICE_USDC_UNITS))
          .map(formatLlmsRoute),
        "",
      ];
      return new Response(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=300",
          ...CORS_HEADERS,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/v1/badge") {
      const verdictRaw = String(url.searchParams.get("verdict") || "SAFE").trim().toUpperCase();
      const verdict = ["SAFE", "WARN", "BLOCK"].includes(verdictRaw) ? verdictRaw : "SAFE";
      const label = String(url.searchParams.get("label") || "SkillShield").trim().slice(0, 32) || "SkillShield";
      const findingsNum = Math.max(0, Number.parseInt(url.searchParams.get("findings") || "0", 10) || 0);
      const color = verdict === "BLOCK" ? "red" : verdict === "WARN" ? "yellow" : "brightgreen";
      const message =
        findingsNum > 0
          ? `${verdict} (${findingsNum} findings)`
          : `${verdict} | 0 risks`;
      return jsonResponse(
        {
          schemaVersion: 1,
          label,
          message,
          color,
          namedLogo: "shield",
        },
        200,
        { "Cache-Control": "public, max-age=300" }
      );
    }

    if (url.pathname === "/v1/demo") {
      if (request.method === "GET") {
        return jsonResponse({
          ok: true,
          endpoint: "/v1/demo",
          method: "POST",
          free: true,
          usage: 'POST JSON {"text": "# SKILL.md content"} for a free prompt-injection & secret preview.',
          paidApi: `${url.origin}/.well-known/x402`,
          webScanner: "https://axionaut.github.io/GoldRush/skillshield/",
        });
      }
      if (request.method !== "POST") {
        return jsonResponse(
          { error: "Method Not Allowed", allowed: ["GET", "POST", "OPTIONS"] },
          405,
          { Allow: "GET, POST, OPTIONS" }
        );
      }
      try {
        const parsed = await parseJsonOrTextBody(request);
        const demoRes = await buildDemoPreview(parsed, url.origin);
        return jsonResponse(demoRes.payload, demoRes.status);
      } catch (err) {
        return jsonResponse(
          { error: err.errorCode || "invalid_request", message: err.message },
          err.statusCode || 400
        );
      }
    }

    if (url.pathname === "/mcp" || url.pathname === "/mcp/") {
      if (request.method === "GET") {
        return jsonResponse({
          ok: true,
          protocol: "mcp",
          protocolVersion: "2025-03-26",
          transport: "streamable-http",
          endpoint: `${url.origin}/mcp`,
          serverInfo: { name: `${SERVICE_NAME} + Skill Shield`, version: "4.0.0" },
          capabilities: { tools: {} },
          payment: {
            protocol: "x402",
            x402Version: 2,
            network: config.network,
            asset: config.asset,
            payTo: config.payTo.address,
            pricing: {
              scan_skill: "$0.002",
              scan_mcp: "$0.002",
              scan_package: "$0.002",
              redact_secrets: "$0.02",
              redact_batch: "$0.02",
              guard_evm_tx: "$0.03",
              repo_audit_deep: "$0.05",
              token_rug_dossier: "$0.05",
            },
          },
          instructions:
            "POST JSON-RPC 2.0 to /mcp. initialize and tools/list are free; tools/call uses x402 PAYMENT-SIGNATURE header (Base USDC).",
          tools: MCP_TOOLS,
        });
      }
      if (request.method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: { ...CORS_HEADERS, Allow: "GET, POST, DELETE, HEAD, OPTIONS" },
        });
      }
      if (request.method === "DELETE") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (request.method !== "POST") {
        return jsonResponse(
          { error: "Method Not Allowed", allowed: ["GET", "POST", "DELETE", "HEAD", "OPTIONS"] },
          405,
          { Allow: "GET, POST, DELETE, HEAD, OPTIONS" }
        );
      }
      let parsed;
      try {
        parsed = await parseJsonOrTextBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err.errorCode || "invalid_request", message: err.message },
          err.statusCode || 400
        );
      }
      let rpc = parsed.body;
      if (!parsed.isJson || !rpc || typeof rpc !== "object") {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            id: null,
            error: { code: -32600, message: "Invalid JSON-RPC request" },
          },
          400
        );
      }
      const mcpRouteSpec = PAID_ROUTES["/mcp"];
      const resolveFreeMcpRpc = (item) => {
        if (!item || typeof item !== "object" || !item.method) return null;
        const itemId = item.id ?? null;
        const m = String(item.method);
        if (m.startsWith("notifications/")) return { notification: true };
        const freeResults = {
          initialize: {
            protocolVersion: "2025-03-26",
            serverInfo: { name: `${SERVICE_NAME} + Skill Shield`, version: "4.0.0" },
            capabilities: { tools: {} },
          },
          ping: {},
          "resources/list": { resources: [] },
          "resources/templates/list": { resourceTemplates: [] },
          "prompts/list": { prompts: [] },
          "roots/list": { roots: [] },
          "logging/setLevel": {},
          "completion/complete": { completion: { values: [], total: 0, hasMore: false } },
          "tools/list": { tools: MCP_TOOLS },
        };
        if (Object.prototype.hasOwnProperty.call(freeResults, m)) {
          return { jsonrpc: "2.0", id: itemId, result: freeResults[m] };
        }
        if (m === "tools/call") return { paid: true };
        return {
          jsonrpc: "2.0",
          id: itemId,
          error: { code: -32601, message: `Method not found: ${m}` },
        };
      };

      if (Array.isArray(rpc)) {
        if (rpc.length === 0) {
          return jsonResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Empty JSON-RPC batch" } },
            400
          );
        }
        if (rpc.length === 1 && rpc[0]?.method === "tools/call") {
          rpc = rpc[0];
        } else {
          const out = rpc
            .map((item) => {
              const resolved = resolveFreeMcpRpc(item);
              if (!resolved) {
                return {
                  jsonrpc: "2.0",
                  id: item?.id ?? null,
                  error: { code: -32600, message: "Invalid Request" },
                };
              }
              if (resolved.notification) return null;
              if (resolved.paid) {
                return {
                  jsonrpc: "2.0",
                  id: item?.id ?? null,
                  error: { code: -32002, message: "Payment Required (send tools/call individually for x402)" },
                };
              }
              return resolved;
            })
            .filter(Boolean);
          return out.length === 0
            ? new Response(null, { status: 204, headers: CORS_HEADERS })
            : jsonResponse(out, 200);
        }
      }

      if (!rpc.method) {
        return buildChallengeResponse(mcpRouteSpec, url, config);
      }
      const id = rpc.id ?? null;
      const freeResolution = resolveFreeMcpRpc(rpc);
      if (freeResolution && freeResolution.notification) {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }
      if (freeResolution && !freeResolution.paid) {
        return jsonResponse(freeResolution, 200);
      }
      if (rpc.method === "tools/call") {
        const toolName = rpc.params?.name;
        const toolArgs = rpc.params?.arguments || {};
        const isGuardTool = toolName === "guard_evm_tx";
        const isRedactBatchTool = toolName === "redact_batch";
        const isRepoAuditDeepTool = toolName === "repo_audit_deep";
        const isTokenRugDossierTool = toolName === "token_rug_dossier";
        const buildRugUrl = () => {
          const rugUrl = new URL(`${url.origin}/v1/token-rug-dossier`);
          if (toolArgs?.address !== undefined) {
            rugUrl.searchParams.set("address", String(toolArgs.address));
          }
          if (toolArgs?.chain !== undefined) {
            rugUrl.searchParams.set("chain", String(toolArgs.chain));
          }
          return rugUrl;
        };
        const effectiveMcpRouteSpec =
          toolName === "redact_secrets"
            ? { ...mcpRouteSpec, priceUnits: REDACT_PRICE_USDC_UNITS }
            : isGuardTool
            ? { ...mcpRouteSpec, priceUnits: TX_GUARD_PRICE_USDC_UNITS }
            : isRedactBatchTool
            ? { ...mcpRouteSpec, priceUnits: REDACT_BATCH_PRICE_USDC_UNITS }
            : isRepoAuditDeepTool
            ? { ...mcpRouteSpec, priceUnits: REPO_AUDIT_DEEP_PRICE_USDC_UNITS }
            : isTokenRugDossierTool
            ? { ...mcpRouteSpec, priceUnits: TOKEN_RUG_DOSSIER_PRICE_USDC_UNITS }
            : mcpRouteSpec;
        return processPaidRequest({
          request,
          url,
          routeSpec: effectiveMcpRouteSpec,
          config,
          fetchFn,
          validateInput: () => {
            if (isGuardTool) {
              return validateTxSignGuardBody({ isJson: true, body: toolArgs });
            }
            if (isRedactBatchTool) {
              return validateRedactBatchBody({ isJson: true, body: toolArgs });
            }
            if (isRepoAuditDeepTool) {
              return validateRepoAuditDeepBody({ isJson: true, body: toolArgs });
            }
            if (isTokenRugDossierTool) {
              return validateTokenRugDossierParams(buildRugUrl());
            }
            return validateMcpCallParams(rpc.params);
          },
          executeAction: async () => {
            if (
              isGuardTool ||
              isRedactBatchTool ||
              isRepoAuditDeepTool ||
              isTokenRugDossierTool
            ) {
              const data = isGuardTool
                ? await executeTxSignGuard({ isJson: true, body: toolArgs }, fetchFn)
                : isRedactBatchTool
                ? await executeRedactBatch({ isJson: true, body: toolArgs })
                : isRepoAuditDeepTool
                ? await executeRepoAuditDeep({ isJson: true, body: toolArgs }, fetchFn)
                : await getTokenRugDossierTelemetry(buildRugUrl(), fetchFn);
              return {
                source_mode: data.source_mode,
                content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
                structuredContent: data,
                isError: false,
              };
            }
            return executeMcpToolCall(rpc.params);
          },
          formatResponse: (mcpResult, x402Receipt) => ({
            jsonrpc: "2.0",
            id,
            result: mcpResult,
            x402: x402Receipt,
          }),
        });
      }
      return jsonResponse(
        {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Method not found: ${rpc.method}` },
        },
        200
      );
    }

    const routeSpec = PAID_ROUTES[url.pathname];
    if (!routeSpec) {
      return jsonResponse(
        {
          error: "Not Found",
          message: `Unknown route ${url.pathname}. Inspect GET / for available GoldRush x402 endpoints.`,
          routes: ["/", "/health", "/v1/demo", "/mcp", ...Object.keys(PAID_ROUTES)],
        },
        404
      );
    }

    const expectedMethod = (routeSpec.method || "GET").toUpperCase();
    if (request.method === "HEAD") {
      const challengeRes = buildChallengeResponse(routeSpec, url, config);
      return new Response(null, {
        status: challengeRes.status,
        headers: challengeRes.headers,
      });
    }
    if (
      expectedMethod === "POST" &&
      request.method === "GET" &&
      !request.headers.get("PAYMENT-SIGNATURE") &&
      !request.headers.get("X-PAYMENT")
    ) {
      return buildChallengeResponse(routeSpec, url, config);
    }
    if (request.method !== expectedMethod) {
      return jsonResponse(
        {
          error: "Method Not Allowed",
          allowed: [expectedMethod, "HEAD", "OPTIONS"],
        },
        405,
        { Allow: `${expectedMethod}, HEAD, OPTIONS` }
      );
    }

    let parsedBody = null;
    if (expectedMethod === "POST") {
      try {
        parsedBody = await parseJsonOrTextBody(request);
      } catch (err) {
        return jsonResponse(
          { error: err.errorCode || "invalid_request", message: err.message },
          err.statusCode || 400
        );
      }
    }

    return processPaidRequest({
      request,
      url,
      routeSpec,
      config,
      fetchFn,
      validateInput: () => {
        if (expectedMethod === "POST") {
          return routeSpec.validateBody
            ? routeSpec.validateBody(parsedBody)
            : validateSkillPostBody(routeSpec.path, parsedBody);
        }
        return routeSpec.validateParams ? routeSpec.validateParams(url) : null;
      },
      executeAction: () =>
        expectedMethod === "POST"
          ? routeSpec.executePost
            ? routeSpec.executePost(parsedBody, fetchFn)
            : executeSkillPostAction(routeSpec.path, parsedBody)
          : routeSpec.fetcher(url, fetchFn),
    });
  };
}

export default {
  fetch: createHandler(),
};
