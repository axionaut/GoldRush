/**
 * GoldRush x402 v6 — High-Frequency $0.002 Agent Primitives (4 routes)
 * - GET /v1/url-extract  ($0.002): SSRF-safe URL -> JSON metadata, OG, JSON-LD, headings, links & word count
 * - GET /v1/tx-decode    ($0.002): Universal EVM 4-byte calldata & tx-hash decoder (OpenChain + Base/ETH RPC)
 * - GET /v1/ens-resolve  ($0.002): ENS (.eth) & Basename (.base.eth) <-> 0x address + avatar resolver
 * - GET /v1/fear-greed   ($0.002): Live Crypto Fear & Greed Index + BTC dominance + 24h market regime
 */

const PRIVATE_HOST_RE =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[::1\]|172\.(1[6-9]|2\d|3[01])\.|.*\.local$|.*\.internal$)/i;

const KNOWN_SELECTORS = {
  "0x095ea7b3": "approve(address,uint256)",
  "0xa9059cbb": "transfer(address,uint256)",
  "0x23b872dd": "transferFrom(address,address,uint256)",
  "0xa22cb465": "setApprovalForAll(address,bool)",
  "0xd505accf": "permit(address,address,uint256,uint256,uint8,bytes32,bytes32)",
  "0x38ed1739": "swapExactTokensForTokens(uint256,uint256,address[],address,uint256)",
  "0x7ff36ab5": "swapExactETHForTokens(uint256,address[],address,uint256)",
  "0x3593564c": "execute(bytes,bytes[],uint256)",
  "0xac9650d8": "multicall(bytes[])",
  "0x5ae401dc": "multicall(uint256,bytes[])",
  "0xd0e30db0": "deposit()",
  "0x2e1a7d4d": "withdraw(uint256)",
  "0x42842e0e": "safeTransferFrom(address,address,uint256)",
  "0xb88d4fde": "safeTransferFrom(address,address,uint256,bytes)",
};

const CHAIN_RPCS = {
  base: "https://mainnet.base.org",
  ethereum: "https://ethereum-rpc.publicnode.com",
  arbitrum: "https://arb1.arbitrum.io/rpc",
  optimism: "https://mainnet.optimism.io",
  polygon: "https://polygon-bor-rpc.publicnode.com",
};

const TX_HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const HEX_DATA_RE = /^0x[a-fA-F0-9]{8,}$/;

function validatePublicUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { error: "invalid_url", message: "Query parameter 'url' is required (https://...)." };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { error: "invalid_url", message: "Query parameter 'url' must be a valid http(s) URL." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { error: "invalid_url", message: "Only http and https URLs are permitted." };
  }
  if (PRIVATE_HOST_RE.test(parsed.hostname)) {
    return { error: "ssrf_blocked", message: "Private, loopback, and link-local hosts are blocked." };
  }
  return null;
}

function stripTags(html) {
  return String(html || "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractMeta(html, attrName, attrVal) {
  const re = new RegExp(
    `<meta\\b[^>]*${attrName}=["']${attrVal}["'][^>]*content=["']([^"']*)["']|<meta\\b[^>]*content=["']([^"']*)["'][^>]*${attrName}=["']${attrVal}["']`,
    "i"
  );
  const m = html.match(re);
  return m ? (m[1] || m[2] || "").trim() : null;
}

export function createV6AgentPrimitiveRoutes({
  MICRO_PRICE_USDC_UNITS = "2000",
  fetchJsonWithTimeout,
  EVM_ADDRESS_RE,
}) {
  async function getUrlExtractTelemetry(url, fetchFn) {
    const targetUrl = String(url.searchParams.get("url") || "").trim();
    let htmlText = "";
    let httpStatus = 200;
    let sourceMode = "live";
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      try {
        const res = await fetchFn(targetUrl, {
          headers: { "User-Agent": "GoldRush-x402-Extractor/1.0", Accept: "text/html,application/xhtml+xml" },
          signal: ctrl.signal,
        });
        httpStatus = res.status;
        htmlText = (await res.text()).slice(0, 150000);
      } finally {
        clearTimeout(timer);
      }
    } catch {
      sourceMode = "fetch_unavailable";
    }

    const titleM = htmlText.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleM ? stripTags(titleM[1]) : null;
    const description = extractMeta(htmlText, "name", "description");
    const canonicalM = htmlText.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
    const canonical = canonicalM ? canonicalM[1].trim() : null;

    const og = {
      title: extractMeta(htmlText, "property", "og:title"),
      description: extractMeta(htmlText, "property", "og:description"),
      type: extractMeta(htmlText, "property", "og:type"),
      image: extractMeta(htmlText, "property", "og:image"),
      url: extractMeta(htmlText, "property", "og:url"),
    };

    const jsonLdTypes = [];
    for (const m of htmlText.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
      try {
        const parsed = JSON.parse(m[1]);
        const items = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of items) {
          if (item && item["@type"]) jsonLdTypes.push(String(item["@type"]));
        }
      } catch {
        // ignore malformed JSON-LD blocks
      }
    }

    const headings = [];
    for (const m of htmlText.matchAll(/<(h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
      const txt = stripTags(m[2]);
      if (txt && headings.length < 12) headings.push({ tag: m[1].toLowerCase(), text: txt.slice(0, 140) });
    }

    const links = [];
    const seen = new Set();
    for (const m of htmlText.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"'#\s]+)["']/gi)) {
      const href = m[1];
      if (!seen.has(href) && links.length < 20) {
        seen.add(href);
        links.push(href);
      }
    }

    const plainText = stripTags(htmlText);
    const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

    return {
      engine: "url-extract",
      source_mode: sourceMode,
      url: targetUrl,
      http_status: httpStatus,
      title,
      description,
      canonical,
      og,
      json_ld_types: jsonLdTypes,
      headings,
      word_count: wordCount,
      outbound_links: links,
      checked_at: new Date().toISOString(),
    };
  }

  async function getTxDecodeTelemetry(url, fetchFn) {
    let dataHex = String(url.searchParams.get("data") || "").trim();
    const txHash = String(url.searchParams.get("hash") || "").trim();
    const chain = String(url.searchParams.get("chain") || "base").trim().toLowerCase();
    let txMeta = null;
    let sourceMode = "live";

    if (!dataHex && txHash && CHAIN_RPCS[chain]) {
      try {
        const rpc = await fetchJsonWithTimeout(
          CHAIN_RPCS[chain],
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getTransactionByHash", params: [txHash] }),
          },
          fetchFn,
          4500
        );
        if (rpc?.result) {
          dataHex = String(rpc.result.input || "0x");
          txMeta = {
            chain,
            hash: txHash,
            from: rpc.result.from || null,
            to: rpc.result.to || null,
            value_wei: rpc.result.value ? BigInt(rpc.result.value).toString() : "0",
            block_number: rpc.result.blockNumber ? parseInt(rpc.result.blockNumber, 16) : null,
          };
        }
      } catch {
        sourceMode = "rpc_fallback";
      }
    }

    const selector = dataHex.length >= 10 ? dataHex.slice(0, 10).toLowerCase() : null;
    const signatures = [];
    if (selector && KNOWN_SELECTORS[selector]) {
      signatures.push(KNOWN_SELECTORS[selector]);
    }
    if (selector && signatures.length === 0) {
      try {
        const oc = await fetchJsonWithTimeout(
          `https://api.openchain.xyz/signature-database/v1/lookup?function=${selector}&filter=true`,
          {},
          fetchFn,
          4000
        );
        const hits = oc?.result?.function?.[selector] || [];
        for (const h of hits.slice(0, 5)) {
          if (h?.name) signatures.push(String(h.name));
        }
      } catch {
        sourceMode = "local_fallback";
      }
    }

    const rawArgsHex = dataHex.length > 10 ? dataHex.slice(10) : "";
    const wordCount = Math.floor(rawArgsHex.length / 64);
    const words = [];
    for (let i = 0; i < Math.min(wordCount, 8); i++) {
      words.push("0x" + rawArgsHex.slice(i * 64, (i + 1) * 64));
    }

    const isApproval =
      selector === "0x095ea7b3" || selector === "0xa22cb465" || selector === "0xd505accf";
    const hasUnlimitedMask = rawArgsHex.toLowerCase().includes("ffffffffffffffffffffffffffffffff");

    return {
      engine: "tx-decode",
      source_mode: sourceMode,
      selector,
      primary_signature: signatures[0] || (dataHex === "0x" ? "native_transfer()" : "unknown"),
      candidate_signatures: signatures,
      arg_word_count: wordCount,
      arg_words_preview: words,
      risk_hints: {
        is_approval_call: isApproval,
        contains_uint256_max_pattern: hasUnlimitedMask,
      },
      tx: txMeta,
      checked_at: new Date().toISOString(),
    };
  }

  async function getEnsResolveTelemetry(url, fetchFn) {
    const nameParam = String(url.searchParams.get("name") || "").trim().toLowerCase();
    const addrParam = String(url.searchParams.get("address") || "").trim();
    const query = nameParam || addrParam;
    let resolved = null;
    let sourceMode = "live";

    try {
      const data = await fetchJsonWithTimeout(
        `https://api.ensideas.com/ens/resolve/${encodeURIComponent(query)}`,
        {},
        fetchFn,
        4500
      );
      if (data && (data.address || data.name)) {
        resolved = {
          address: data.address || null,
          name: data.name || null,
          display_name: data.displayName || data.name || null,
          avatar: data.avatar || null,
          provider: "ensideas",
        };
      }
    } catch {
      sourceMode = "fallback";
    }

    if (!resolved) {
      try {
        const w3 = await fetchJsonWithTimeout(
          `https://api.web3.bio/ns/ens/${encodeURIComponent(query)}`,
          {},
          fetchFn,
          4500
        );
        if (w3 && (w3.address || w3.identity)) {
          resolved = {
            address: w3.address || null,
            name: w3.identity || null,
            display_name: w3.displayName || w3.identity || null,
            avatar: w3.avatar || null,
            provider: "web3.bio",
          };
          sourceMode = "live";
        }
      } catch {
        sourceMode = "unresolved";
      }
    }

    return {
      engine: "ens-resolve",
      source_mode: sourceMode,
      query,
      resolved: Boolean(resolved && (resolved.address || resolved.name)),
      address: resolved?.address || (EVM_ADDRESS_RE.test(addrParam) ? addrParam : null),
      name: resolved?.name || (nameParam || null),
      display_name: resolved?.display_name || null,
      avatar: resolved?.avatar || null,
      provider: resolved?.provider || null,
      checked_at: new Date().toISOString(),
    };
  }

  async function getFearGreedTelemetry(_url, fetchFn) {
    let fng = null;
    let globalStats = null;
    let sourceMode = "live";

    const [fngRes, cgRes] = await Promise.allSettled([
      fetchJsonWithTimeout("https://api.alternative.me/fng/?limit=7", {}, fetchFn, 4500),
      fetchJsonWithTimeout("https://api.coingecko.com/api/v3/global", {}, fetchFn, 4500),
    ]);

    if (fngRes.status === "fulfilled" && Array.isArray(fngRes.value?.data) && fngRes.value.data.length > 0) {
      const latest = fngRes.value.data[0];
      const history = fngRes.value.data.map((d) => ({
        value: Number(d.value),
        classification: String(d.value_classification || ""),
        timestamp: Number(d.timestamp),
      }));
      fng = {
        value: Number(latest.value),
        classification: String(latest.value_classification || ""),
        timestamp: Number(latest.timestamp),
        seven_day_avg: Number(
          (history.reduce((acc, x) => acc + x.value, 0) / history.length).toFixed(1)
        ),
        history_7d: history,
      };
    }

    if (cgRes.status === "fulfilled" && cgRes.value?.data) {
      const d = cgRes.value.data;
      globalStats = {
        btc_dominance_pct: d.market_cap_percentage?.btc != null ? Number(d.market_cap_percentage.btc.toFixed(2)) : null,
        eth_dominance_pct: d.market_cap_percentage?.eth != null ? Number(d.market_cap_percentage.eth.toFixed(2)) : null,
        market_cap_change_24h_pct:
          d.market_cap_change_percentage_24h_usd != null
            ? Number(d.market_cap_change_percentage_24h_usd.toFixed(2))
            : null,
        active_cryptocurrencies: d.active_cryptocurrencies || null,
      };
    }

    if (!fng && !globalStats) {
      sourceMode = "snapshot_fallback";
      fng = { value: 50, classification: "Neutral", timestamp: Math.floor(Date.now() / 1000), seven_day_avg: 50, history_7d: [] };
    }

    const regime =
      fng && fng.value <= 25
        ? "extreme_fear"
        : fng && fng.value <= 45
        ? "fear"
        : fng && fng.value >= 75
        ? "extreme_greed"
        : fng && fng.value >= 55
        ? "greed"
        : "neutral";

    return {
      engine: "fear-greed",
      source_mode: sourceMode,
      regime,
      fear_greed: fng,
      market_global: globalStats,
      checked_at: new Date().toISOString(),
    };
  }

  const V6_AGENT_PRIMITIVE_ROUTES = {
    "/v1/url-extract": {
      path: "/v1/url-extract",
      method: "GET",
      priceUnits: MICRO_PRICE_USDC_UNITS,
      category: "data",
      title: "Structured URL Metadata & JSON-LD Extractor",
      description:
        "SSRF-safe URL extractor ($0.002 USDC) returning structured title, meta description, canonical, OpenGraph, JSON-LD types, headings, word count, and outbound links.",
      tags: ["web", "extract", "metadata", "json", "x402"],
      requiredParams: ["url"],
      queryParamsSchema: {
        url: {
          type: "string",
          description: "Public http(s) URL to extract structured metadata from.",
          examples: ["https://axionaut.github.io/GoldRush/"],
        },
      },
      exampleQueryParams: { url: "https://axionaut.github.io/GoldRush/" },
      exampleResponse: {
        engine: "url-extract",
        source_mode: "live",
        title: "Axionaut Lab — AI Security Tools, x402 APIs & Kits",
        word_count: 832,
      },
      validateParams: (url) => validatePublicUrl(url.searchParams.get("url")),
      fetcher: getUrlExtractTelemetry,
    },
    "/v1/tx-decode": {
      path: "/v1/tx-decode",
      method: "GET",
      priceUnits: MICRO_PRICE_USDC_UNITS,
      category: "blockchain",
      title: "Universal EVM Calldata & Transaction Decoder",
      description:
        "Decodes 4-byte EVM calldata or live tx hash ($0.002 USDC) via OpenChain signature DB + Base/ETH/Arb/OP/Polygon RPC with approval/drainer risk hints.",
      tags: ["evm", "decode", "calldata", "base", "x402"],
      queryParamsSchema: {
        data: {
          type: "string",
          description: "0x-prefixed hex calldata (at least 4 bytes / 10 chars). Required if 'hash' omitted.",
          examples: ["0x095ea7b30000000000000000000000001111111111111111111111111111111111111111ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"],
        },
        hash: {
          type: "string",
          description: "Optional 0x-prefixed 64-hex transaction hash to fetch & decode from RPC.",
        },
        chain: {
          type: "string",
          description: "Chain for tx hash lookup: base (default), ethereum, arbitrum, optimism, polygon.",
          examples: ["base"],
        },
      },
      exampleQueryParams: {
        data: "0x095ea7b30000000000000000000000001111111111111111111111111111111111111111ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
      },
      exampleResponse: {
        engine: "tx-decode",
        selector: "0x095ea7b3",
        primary_signature: "approve(address,uint256)",
        risk_hints: { is_approval_call: true, contains_uint256_max_pattern: true },
      },
      validateParams: (url) => {
        const data = String(url.searchParams.get("data") || "").trim();
        const hash = String(url.searchParams.get("hash") || "").trim();
        const chain = String(url.searchParams.get("chain") || "base").trim().toLowerCase();
        if (!data && !hash) {
          return { error: "invalid_params", message: "Provide either 'data' (0x calldata) or 'hash' (0x tx hash)." };
        }
        if (data && !HEX_DATA_RE.test(data)) {
          return { error: "invalid_data", message: "'data' must be 0x-prefixed hex with at least 4 bytes." };
        }
        if (hash && !TX_HASH_RE.test(hash)) {
          return { error: "invalid_hash", message: "'hash' must be a 0x-prefixed 64-hex-character tx hash." };
        }
        if (hash && !CHAIN_RPCS[chain]) {
          return { error: "invalid_chain", message: `Unsupported chain '${chain}'. Use base, ethereum, arbitrum, optimism, or polygon.` };
        }
        return null;
      },
      fetcher: getTxDecodeTelemetry,
    },
    "/v1/ens-resolve": {
      path: "/v1/ens-resolve",
      method: "GET",
      priceUnits: MICRO_PRICE_USDC_UNITS,
      category: "blockchain",
      title: "ENS & Basename Identity Resolver",
      description:
        "Forward and reverse resolver ($0.002 USDC) mapping .eth / .base.eth names to 0x addresses, display names, and avatars for AI agent payments.",
      tags: ["ens", "identity", "base", "ethereum", "x402"],
      queryParamsSchema: {
        name: {
          type: "string",
          description: "ENS or Basename handle (e.g. vitalik.eth). Provide either 'name' or 'address'.",
          examples: ["vitalik.eth"],
        },
        address: {
          type: "string",
          description: "0x-prefixed EVM address for reverse lookup.",
        },
      },
      exampleQueryParams: { name: "vitalik.eth" },
      exampleResponse: {
        engine: "ens-resolve",
        resolved: true,
        name: "vitalik.eth",
        address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      },
      validateParams: (url) => {
        const name = String(url.searchParams.get("name") || "").trim();
        const addr = String(url.searchParams.get("address") || "").trim();
        if (!name && !addr) {
          return { error: "invalid_params", message: "Provide either 'name' (e.g. vitalik.eth) or 'address' (0x...)." };
        }
        if (name && !/^[a-zA-Z0-9-]+\.[a-zA-Z0-9.-]+$/.test(name)) {
          return { error: "invalid_name", message: "'name' must be a valid domain handle such as vitalik.eth." };
        }
        if (addr && !EVM_ADDRESS_RE.test(addr)) {
          return { error: "invalid_address", message: "'address' must be a valid 0x-prefixed 40-hex EVM address." };
        }
        return null;
      },
      fetcher: getEnsResolveTelemetry,
    },
    "/v1/fear-greed": {
      path: "/v1/fear-greed",
      method: "GET",
      priceUnits: MICRO_PRICE_USDC_UNITS,
      category: "finance",
      title: "Crypto Fear & Greed + BTC Dominance Oracle",
      description:
        "Live Crypto Fear & Greed Index with 7-day average, market regime classification, BTC/ETH dominance, and 24h market-cap change ($0.002 USDC).",
      tags: ["sentiment", "macro", "btc", "trading", "x402"],
      queryParamsSchema: {},
      exampleQueryParams: {},
      exampleResponse: {
        engine: "fear-greed",
        regime: "neutral",
        fear_greed: { value: 52, classification: "Neutral", seven_day_avg: 49.4 },
      },
      validateParams: () => null,
      fetcher: getFearGreedTelemetry,
    },
  };

  return { V6_AGENT_PRIMITIVE_ROUTES };
}
