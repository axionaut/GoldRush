/**
 * GoldRush x402 Agentic Telemetry API
 *
 * Zero-dependency Cloudflare Worker & Node v20 Web API server exposing GoldRush's
 * live quant, DeFi yield, L2 gas, cross-venue spot, and zero-KYC bounty intelligence
 * behind x402 v2 HTTP 402 micropayments ($0.005 USDC on Base eip155:8453) settled
 * gaslessly via the PayAI facilitator (https://facilitator.payai.network).
 */

import { VERIFIED_SNAPSHOT } from "./snapshot.mjs";

export const DEFAULT_FACILITATOR_URL = "https://facilitator.payai.network";
export const BASE_NETWORK_CAIP2 = "eip155:8453";
export const BASE_NETWORK_V1 = "base";
export const USDC_BASE_ADDRESS = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const DEFAULT_PRICE_USDC_UNITS = "5000"; // $0.005 USDC (6 decimals)
export const DEFAULT_MAX_TIMEOUT_SECONDS = 300;
export const UNCONFIGURED_PAY_TO_PLACEHOLDER =
  "0x000000000000000000000000000000000000dEaD";

const SERVICE_NAME = "GoldRush x402 Telemetry API";
const EVM_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers":
    "Content-Type, Authorization, PAYMENT-SIGNATURE, X-PAYMENT",
  "Access-Control-Expose-Headers":
    "WWW-Authenticate, PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE, X-GoldRush-PayTo-Status",
};

const RPC_CHAINS = {
  base: {
    rpc: "https://mainnet.base.org",
    nativeToken: "ETH",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: true,
  },
  optimism: {
    rpc: "https://mainnet.optimism.io",
    nativeToken: "ETH",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: null,
  },
  arbitrum: {
    rpc: "https://arb1.arbitrum.io/rpc",
    nativeToken: "ETH",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: true,
  },
  polygon: {
    rpc: "https://polygon-bor-rpc.publicnode.com",
    nativeToken: "POL",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: null,
  },
  ethereum: {
    rpc: "https://ethereum-rpc.publicnode.com",
    nativeToken: "ETH",
    aaveV3FlashFeeBps: 5,
    balancerV2FlashFeePct: 0.0,
    morphoBlueDeployed: true,
    sparklendFlashFeeBps: 0,
  },
};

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
  const network = String(env?.NETWORK || BASE_NETWORK_CAIP2).trim();
  const asset = String(env?.USDC_BASE_ADDRESS || USDC_BASE_ADDRESS).trim();
  const amount = String(
    env?.PRICE_USDC_UNITS || DEFAULT_PRICE_USDC_UNITS
  ).trim();
  const maxTimeoutSeconds = Number(
    env?.MAX_TIMEOUT_SECONDS || DEFAULT_MAX_TIMEOUT_SECONDS
  );
  const payaiApiKey = String(env?.PAYAI_API_KEY || "").trim();
  const allowPlaceholderPayTo =
    String(env?.ALLOW_PLACEHOLDER_PAYTO || "").toLowerCase() === "true";

  return {
    payTo,
    facilitatorUrl,
    network,
    asset,
    amount,
    maxTimeoutSeconds: Number.isFinite(maxTimeoutSeconds)
      ? maxTimeoutSeconds
      : DEFAULT_MAX_TIMEOUT_SECONDS,
    payaiApiKey,
    allowPlaceholderPayTo,
  };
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
    signal: options.signal || AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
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

async function fetchCoinbaseSpot(fetchFn, pair) {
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
    return (bid + ask) / 2;
  }
  return Number.isFinite(price) && price > 0 ? price : null;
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
        const [gasRes, blockRes] = await Promise.all([
          fetchJsonWithTimeout(
            fetchFn,
            cfg.rpc,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 1,
                method: "eth_gasPrice",
                params: [],
              }),
            },
            3500
          ),
          fetchJsonWithTimeout(
            fetchFn,
            cfg.rpc,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                jsonrpc: "2.0",
                id: 2,
                method: "eth_blockNumber",
                params: [],
              }),
            },
            3500
          ),
        ]);

        const gasWei = parseInt(gasRes?.result || "0x0", 16);
        const blockNumber = parseInt(blockRes?.result || "0x0", 16);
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
          rpc_used: cfg.rpc,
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

  const krakenMap = {
    BTC: "XBTUSD",
    ETH: "ETHUSD",
    SOL: "SOLUSD",
    LINK: "LINKUSD",
    AVAX: "AVAXUSD",
    DOGE: "XDGUSD",
  };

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

export const PAID_ROUTES = {
  "/v1/funding-arb": {
    path: "/v1/funding-arb",
    category: "finance",
    title: "Perp Funding Rate Arbitrage Feed",
    description:
      "Live perpetual funding rates, annualized cash-and-carry APYs, and breakeven days across Hyperliquid and Bybit Linear.",
    tags: ["quant", "funding-arb", "perps", "defi", "x402", "base"],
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
    category: "defi",
    title: "Institutional USDC DeFi Yield Feed",
    description:
      "Live stablecoin and USDC DeFi yield rankings filtered by TVL threshold across Base, Ethereum, Solana, and L2s.",
    tags: ["defi", "yield", "usdc", "stablecoin", "x402", "base"],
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
    category: "blockchain",
    title: "Live L2 Gas & Flash-Loan Cost Matrix",
    description:
      "Live RPC gas prices, flash-arbitrage execution USD costs, txs per $1, and Aave v3 / Balancer v2 / Morpho Blue flash-loan fee metadata across Base, Optimism, Arbitrum, Polygon, and Ethereum.",
    tags: ["l2", "gas", "base", "flash-loan", "mev", "x402"],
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
    category: "finance",
    title: "Cross-Venue Spot Spread & Stablecoin Peg Monitor",
    description:
      "Live cross-venue bid/ask spreads across Coinbase, Kraken, and Hyperliquid plus stablecoin peg deviation telemetry.",
    tags: ["spot-arb", "spreads", "stablecoin", "peg", "x402", "base"],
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
    category: "security",
    title: "Zero-KYC Bug Bounty & Autonomous Earning Radar",
    description:
      "Curated zero-KYC, non-CAPTCHA smart contract bug bounties (Immunefi, Cantina) and zero-capital autonomous bounty paths.",
    tags: ["security", "bounties", "zero-kyc", "immunefi", "cantina", "x402"],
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
    category: "finance",
    title: "Unified GoldRush Multi-Engine Telemetry Bundle",
    description:
      "Combined snapshot across funding-arb, defi-yield, l2-gas, spot-arb, and zero-KYC bounties in a single x402 call.",
    tags: ["bundle", "quant", "defi", "l2-gas", "bounties", "x402"],
    queryParamsSchema: {},
    exampleQueryParams: {},
    exampleOutput: {
      engine: "goldrush-unified-snapshot",
      funding_arb: { total_opportunities: 434 },
      defi_yield: { total_matching_pools: 129 },
    },
    fetcher: getSnapshotBundle,
  },
};

export function buildBazaarExtension(routeSpec) {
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
              required: [],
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
  if (version === 1) {
    return {
      scheme: "exact",
      network: BASE_NETWORK_V1,
      maxAmountRequired: config.amount,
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
    amount: config.amount,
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
  const priceUsd = (Number(config.amount || DEFAULT_PRICE_USDC_UNITS) / 1e6).toFixed(6);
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
  };

  for (const routeSpec of Object.values(PAID_ROUTES)) {
    const operationId = `get_${routeSpec.path.replace(/^\/v1\//, "").replace(/-/g, "_")}`;
    const parameters = Object.entries(routeSpec.queryParamsSchema || {}).map(
      ([name, prop]) => ({
        in: "query",
        name,
        required: false,
        description: prop.description || "",
        schema: {
          type: prop.type || "string",
          ...(prop.examples ? { examples: prop.examples } : {}),
        },
      })
    );

    paths[routeSpec.path] = {
      get: {
        operationId,
        summary: routeSpec.title,
        description: routeSpec.description,
        tags: routeSpec.tags,
        "x-payment-info": {
          price: {
            mode: "fixed",
            currency: "USD",
            amount: priceUsd,
          },
          protocols: [{ x402: {} }],
        },
        ...(parameters.length > 0 ? { parameters } : {}),
        responses: {
          200: {
            description: "Paid telemetry JSON response",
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
      version: "1.0.0",
      description:
        "Machine-to-machine live perpetual funding arbitrage, DeFi USDC yield, L2 flash-arb gas matrix, cross-venue spot spreads, and zero-KYC bug bounty telemetry over HTTP 402 (x402 v2).",
      "x-guidance":
        "All /v1/* GET endpoints are protected by x402 v2 ($0.005 USDC on Base eip155:8453, gasless settlement via PayAI). Call any /v1/* route without payment to receive the HTTP 402 PAYMENT-REQUIRED challenge, sign an EIP-3009 transferWithAuthorization, and retry with PAYMENT-SIGNATURE.",
    },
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
  const wwwAuth = `x402 realm="GoldRush", network="${config.network}", asset="${config.asset}", amount="${config.amount}", payTo="${config.payTo.address}"`;

  return jsonResponse(
    payload,
    402,
    {
      "PAYMENT-REQUIRED": encodedRequirement,
      "WWW-Authenticate": wwwAuth,
      "Cache-Control": "no-store",
      "X-GoldRush-PayTo-Status": config.payTo.status,
    },
    "Payment Required"
  );
}

async function callFacilitator(fetchFn, config, endpoint, body) {
  const headers = {
    "Content-Type": "application/json",
  };
  if (config.payaiApiKey) {
    headers.Authorization = `Bearer ${config.payaiApiKey}`;
  }

  const res = await fetchFn(`${config.facilitatorUrl}${endpoint}`, {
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

export function createHandler({ fetchImpl } = {}) {
  return async function handleRequest(request, env = {}) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const fetchFn = fetchImpl || env?.__fetch || globalThis.fetch;
    const url = new URL(request.url);
    const config = getConfig(env);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        protocol: "x402",
        x402Version: 2,
        facilitator: config.facilitatorUrl,
        network: config.network,
        asset: config.asset,
        priceUsd: "0.005",
        amount: config.amount,
        payToConfigured: config.payTo.configured,
        payToStatus: config.payTo.status,
        payTo: config.payTo.configured ? config.payTo.address : null,
        routes: Object.keys(PAID_ROUTES),
      });
    }

    if (request.method === "GET" && url.pathname === "/openapi.json") {
      return jsonResponse(buildOpenApiDocument(url, config), 200, {
        "Cache-Control": "public, max-age=300",
      });
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/.well-known/x402")) {
      const resources = Object.values(PAID_ROUTES).map((routeSpec) => {
        const resourceUrl = `${url.origin}${routeSpec.path}`;
        return {
          url: resourceUrl,
          resource: resourceUrl,
          type: "http",
          method: "GET",
          x402Version: 2,
          title: routeSpec.title,
          description: routeSpec.description,
          mimeType: "application/json",
          serviceName: SERVICE_NAME,
          tags: routeSpec.tags,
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

      return jsonResponse({
        ok: true,
        service: SERVICE_NAME,
        protocol: "x402",
        x402Version: 2,
        discoveryUrl: `${url.origin}/.well-known/x402`,
        llmsTxtUrl: `${url.origin}/llms.txt`,
        facilitator: config.facilitatorUrl,
        pricing: {
          priceUsd: "0.005",
          amount: config.amount,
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
      });
    }

    if (request.method === "GET" && url.pathname === "/llms.txt") {
      const lines = [
        `# ${SERVICE_NAME}`,
        "",
        `> Machine-to-machine paid market, DeFi yield, L2 gas, and zero-KYC security bounty telemetry over HTTP 402 (x402 v2).`,
        "",
        `- Protocol: x402 v2 (exact, EIP-3009 USDC on Base ${config.network})`,
        `- Price: $0.005 USDC (${config.amount} units of ${config.asset}) per GET request`,
        `- Gasless Facilitator: ${config.facilitatorUrl}`,
        `- PayTo: ${config.payTo.address}`,
        `- Machine Discovery JSON: ${url.origin}/.well-known/x402`,
        `- OpenAPI 3.1 Spec: ${url.origin}/openapi.json`,
        `- Health Check: ${url.origin}/health`,
        "",
        "## Paid Endpoints",
        ...Object.values(PAID_ROUTES).map((r) => {
          const qs = new URLSearchParams(r.exampleQueryParams || {}).toString();
          const ex = qs ? `${url.origin}${r.path}?${qs}` : `${url.origin}${r.path}`;
          return `- GET ${r.path}: ${r.description} Example: ${ex}`;
        }),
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

    const routeSpec = PAID_ROUTES[url.pathname];
    if (!routeSpec) {
      return jsonResponse(
        {
          error: "Not Found",
          message: `Unknown route ${url.pathname}. Inspect GET / for available GoldRush x402 endpoints.`,
          routes: ["/", "/health", ...Object.keys(PAID_ROUTES)],
        },
        404
      );
    }

    if (request.method !== "GET") {
      return jsonResponse(
        {
          error: "Method Not Allowed",
          allowed: ["GET", "OPTIONS"],
        },
        405,
        { Allow: "GET, OPTIONS" }
      );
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
          message: "Unable to reach PayAI facilitator /verify endpoint.",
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

    let telemetryData;
    try {
      telemetryData = await routeSpec.fetcher(url, fetchFn);
    } catch (err) {
      logEvent("error", "telemetry_fetch_error", {
        path: routeSpec.path,
        error: err?.message || String(err),
      });
      return jsonResponse(
        {
          error: "telemetry_unavailable",
          message: "Failed to build telemetry response before settlement.",
        },
        500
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
          message: "Unable to reach PayAI facilitator /settle endpoint.",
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
    logEvent("info", "payment_settled", {
      path: routeSpec.path,
      network: settleRes.data.network || expectedNetwork,
      transaction: settleRes.data.transaction,
      payer: settleRes.data.payer,
      sourceMode: telemetryData.source_mode,
    });

    return jsonResponse(
      {
        ...telemetryData,
        x402: {
          settled: true,
          x402Version,
          scheme: "exact",
          network: settleRes.data.network || expectedNetwork,
          asset: config.asset,
          amount: config.amount,
          amountUsdc: "0.005",
          payTo: config.payTo.address,
          transaction: settleRes.data.transaction || "",
          payer: settleRes.data.payer || verifyRes.data.payer || "",
        },
      },
      200,
      {
        "PAYMENT-RESPONSE": encodedSettlement,
        "X-PAYMENT-RESPONSE": encodedSettlement,
        "Cache-Control": "no-store",
        "X-GoldRush-PayTo-Status": config.payTo.status,
      }
    );
  };
}

export default {
  fetch: createHandler(),
};
