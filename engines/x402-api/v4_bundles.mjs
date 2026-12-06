/**
 * GoldRush x402 v4 High-Ticket Composite Bundle Routes ($0.10 - $0.50 USDC)
 *
 * Pure zero-API-key modules engineered for Cloudflare Workers (<15 subrequests/call):
 * - POST /v1/batch-token-shield    ($0.10 / 100000 units): Multi-token GoPlus + Honeypot.is + DexScreener rug sweep
 * - POST /v1/repo-security-bundle  ($0.25 / 250000 units): GitHub repo SkillShield + secret leak + OSV.dev CVE scan
 * - POST /v1/contract-trust-dossier ($0.50 / 500000 units): Contract security + Sourcify verification + DexScreener + DeFiLlama TVL
 */

import {
  redactSecrets,
  scanMcpManifest,
  scanPackageManifest,
  scanSkillMarkdown,
} from "./skill_shield.mjs";

const BUNDLE_CHAINS = {
  base: { chainId: 8453, dsId: "base" },
  ethereum: { chainId: 1, dsId: "ethereum" },
  arbitrum: { chainId: 42161, dsId: "arbitrum" },
  optimism: { chainId: 10, dsId: "optimism" },
  polygon: { chainId: 137, dsId: "polygon" },
  bsc: { chainId: 56, dsId: "bsc" },
  avalanche: { chainId: 43114, dsId: "avalanche" },
};

const REPO_SLUG_RE = /^[a-zA-Z0-9._-]{1,64}\/[a-zA-Z0-9._-]{1,100}$/;
const REF_RE = /^[a-zA-Z0-9._/-]{1,80}$/;
const PROTOCOL_SLUG_RE = /^[a-z0-9-]{1,80}$/i;

export function createV4BundleRoutes({
  fetchJsonWithTimeout,
  roundTo,
  EVM_ADDRESS_RE,
  BATCH_PRICE_USDC_UNITS = "100000",
  REPO_BUNDLE_PRICE_USDC_UNITS = "250000",
  DOSSIER_PRICE_USDC_UNITS = "500000",
}) {
  function validateBatchTokenBody(parsed) {
    if (!parsed?.isJson || !parsed.body || typeof parsed.body !== "object") {
      return {
        status: 400,
        error: "invalid_input",
        message: "JSON body with 'addresses' array (1-10 EVM 0x addresses) is required.",
      };
    }
    const rawList = parsed.body.addresses;
    if (!Array.isArray(rawList) || rawList.length === 0 || rawList.length > 25) {
      return {
        status: 400,
        error: "invalid_addresses",
        message: "'addresses' must be a non-empty array of 1 to 25 EVM token addresses.",
      };
    }
    for (const addr of rawList) {
      if (!EVM_ADDRESS_RE.test(String(addr || "").trim())) {
        return {
          status: 400,
          error: "invalid_address",
          message: `Invalid EVM address in 'addresses': ${String(addr)}`,
        };
      }
    }
    const chain = String(parsed.body.chain || "base").trim().toLowerCase();
    if (!BUNDLE_CHAINS[chain]) {
      return {
        status: 400,
        error: "unsupported_chain",
        message: `Unsupported chain '${chain}'. Supported: ${Object.keys(BUNDLE_CHAINS).join(", ")}.`,
      };
    }
    return null;
  }

  async function executeBatchTokenShield(parsed, fetchFn) {
    const chainKey = String(parsed.body.chain || "base").trim().toLowerCase();
    const chainCfg = BUNDLE_CHAINS[chainKey];
    const uniqueAddrs = [];
    const seen = new Set();
    for (const raw of parsed.body.addresses) {
      const addr = String(raw).trim();
      const lower = addr.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        uniqueAddrs.push(addr);
      }
    }
    const addrCsvLower = uniqueAddrs.map((a) => a.toLowerCase()).join(",");
    const dsCsv = uniqueAddrs.slice(0, 25).join(",");
    const hpSubset = uniqueAddrs.slice(0, 10);

    const [gpRes, dsRes, ...hpSettled] = await Promise.allSettled([
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.gopluslabs.io/api/v1/token_security/${chainCfg.chainId}?contract_addresses=${addrCsvLower}`,
        {},
        6000
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.dexscreener.com/latest/dex/tokens/${dsCsv}`,
        {},
        5000
      ),
      ...hpSubset.map((addr) =>
        fetchJsonWithTimeout(
          fetchFn,
          `https://api.honeypot.is/v2/IsHoneypot?address=${addr}&chainID=${chainCfg.chainId}`,
          {},
          4500
        )
      ),
    ]);

    const gpMap =
      gpRes.status === "fulfilled" && gpRes.value?.result ? gpRes.value.result : {};
    const dsPairsAll =
      dsRes.status === "fulfilled" && Array.isArray(dsRes.value?.pairs)
        ? dsRes.value.pairs
        : [];
    const hpByAddr = new Map();
    hpSubset.forEach((addr, idx) => {
      if (hpSettled[idx]?.status === "fulfilled") {
        hpByAddr.set(addr.toLowerCase(), hpSettled[idx].value);
      }
    });

    const tokens = uniqueAddrs.map((addr) => {
      const lower = addr.toLowerCase();
      const gp = gpMap[lower] || null;
      const hp = hpByAddr.get(lower) || null;
      const pairs = dsPairsAll
        .filter(
          (p) =>
            String(p.chainId || "").toLowerCase() === chainCfg.dsId &&
            String(p.baseToken?.address || "").toLowerCase() === lower
        )
        .sort((a, b) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0));
      const topPair = pairs[0] || null;

      const flags = [];
      let score = 0;
      const isHoneypot = gp?.is_honeypot === "1" || hp?.honeypotResult?.isHoneypot === true;
      if (isHoneypot) {
        flags.push("HONEYPOT_DETECTED");
        score += 75;
      }
      if (gp?.cannot_buy === "1") {
        flags.push("CANNOT_BUY");
        score += 40;
      }
      const sellTaxPct = Number.isFinite(Number(hp?.simulationResult?.sellTax))
        ? roundTo(Number(hp.simulationResult.sellTax), 2)
        : gp?.sell_tax !== undefined
        ? roundTo(Number(gp.sell_tax) * 100, 2)
        : null;
      const buyTaxPct = Number.isFinite(Number(hp?.simulationResult?.buyTax))
        ? roundTo(Number(hp.simulationResult.buyTax), 2)
        : gp?.buy_tax !== undefined
        ? roundTo(Number(gp.buy_tax) * 100, 2)
        : null;
      if (sellTaxPct !== null && sellTaxPct > 10) {
        flags.push(`HIGH_SELL_TAX_${sellTaxPct}PCT`);
        score += sellTaxPct >= 50 ? 50 : 25;
      }
      if (buyTaxPct !== null && buyTaxPct > 10) {
        flags.push(`HIGH_BUY_TAX_${buyTaxPct}PCT`);
        score += 20;
      }
      if (gp?.is_open_source === "0" || hp?.contractCode?.openSource === false) {
        flags.push("UNVERIFIED_SOURCE");
        score += 20;
      }
      const topLiquidityUsd = topPair?.liquidity?.usd
        ? roundTo(Number(topPair.liquidity.usd), 2)
        : null;
      if (topLiquidityUsd !== null && topLiquidityUsd < 10000) {
        flags.push("LOW_LIQUIDITY_UNDER_10K");
        score += 15;
      }
      const clamped = Math.min(100, score);
      const verdict = clamped >= 50 ? "DANGER" : clamped >= 20 ? "CAUTION" : "SAFE";
      return {
        address: addr,
        symbol: gp?.token_symbol || hp?.token?.symbol || topPair?.baseToken?.symbol || null,
        name: gp?.token_name || hp?.token?.name || topPair?.baseToken?.name || null,
        verdict,
        risk_score: clamped,
        is_honeypot: isHoneypot,
        buy_tax_pct: buyTaxPct,
        sell_tax_pct: sellTaxPct,
        top_liquidity_usd: topLiquidityUsd,
        top_dex: topPair?.dexId || null,
        flags,
      };
    });

    const summary = {
      total_scanned: tokens.length,
      safe: tokens.filter((t) => t.verdict === "SAFE").length,
      caution: tokens.filter((t) => t.verdict === "CAUTION").length,
      danger: tokens.filter((t) => t.verdict === "DANGER").length,
    };

    return {
      engine: "batch-token-shield",
      source_mode:
        gpRes.status === "fulfilled" && dsRes.status === "fulfilled"
          ? "live"
          : gpRes.status === "fulfilled" || dsRes.status === "fulfilled"
          ? "partial_live"
          : "upstream_unavailable",
      fetched_at: new Date().toISOString(),
      chain: chainKey,
      chain_id: chainCfg.chainId,
      summary,
      tokens,
    };
  }

  function validateRepoBundleBody(parsed) {
    if (!parsed?.isJson || !parsed.body || typeof parsed.body !== "object") {
      return {
        status: 400,
        error: "invalid_input",
        message: "JSON body with 'repo' ('owner/name') is required.",
      };
    }
    const repo = String(parsed.body.repo || "").trim();
    if (!REPO_SLUG_RE.test(repo)) {
      return {
        status: 400,
        error: "invalid_repo",
        message: "Field 'repo' must match 'owner/name' (e.g. 'coinbase/x402').",
      };
    }
    if (parsed.body.ref && !REF_RE.test(String(parsed.body.ref).trim())) {
      return {
        status: 400,
        error: "invalid_ref",
        message: "Invalid git branch/tag 'ref' parameter.",
      };
    }
    return null;
  }

  async function fetchTextSafe(fetchFn, url, maxBytes = 120000) {
    try {
      const res = await fetchFn(url, {
        headers: { "User-Agent": "GoldRush-Repo-Security-Auditor/1.0" },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) return null;
      const txt = await res.text();
      return txt.slice(0, maxBytes);
    } catch {
      return null;
    }
  }

  async function executeRepoSecurityBundle(parsed, fetchFn) {
    const repo = String(parsed.body.repo || "").trim();
    const ghHeaders = {
      "User-Agent": "GoldRush-Repo-Security-Auditor/1.0",
      Accept: "application/vnd.github+json",
    };

    let repoMeta = null;
    let defaultBranch = String(parsed.body.ref || "").trim() || "main";
    try {
      repoMeta = await fetchJsonWithTimeout(
        fetchFn,
        `https://api.github.com/repos/${repo}`,
        { headers: ghHeaders },
        4500
      );
      if (!parsed.body.ref && repoMeta?.default_branch) {
        defaultBranch = repoMeta.default_branch;
      }
    } catch {
      // Fallback to provided/main ref on raw.githubusercontent.com
    }

    let rawBase = `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(defaultBranch)}`;
    let [readmeTxt, skillTxt, pkgTxt, mcpTxt] = await Promise.all([
      fetchTextSafe(fetchFn, `${rawBase}/README.md`),
      fetchTextSafe(fetchFn, `${rawBase}/SKILL.md`),
      fetchTextSafe(fetchFn, `${rawBase}/package.json`),
      fetchTextSafe(fetchFn, `${rawBase}/.well-known/mcp.json`),
    ]);

    if (!parsed.body.ref && !repoMeta && !readmeTxt && !pkgTxt && defaultBranch === "main") {
      defaultBranch = "master";
      rawBase = `https://raw.githubusercontent.com/${repo}/master`;
      [readmeTxt, skillTxt, pkgTxt, mcpTxt] = await Promise.all([
        fetchTextSafe(fetchFn, `${rawBase}/README.md`),
        fetchTextSafe(fetchFn, `${rawBase}/SKILL.md`),
        fetchTextSafe(fetchFn, `${rawBase}/package.json`),
        fetchTextSafe(fetchFn, `${rawBase}/.well-known/mcp.json`),
      ]);
    }

    const audits = {};
    let totalScore = 0;

    if (readmeTxt) {
      const [readmeScan, readmeSecrets] = await Promise.all([
        scanSkillMarkdown(readmeTxt, { sourceName: `${repo}/README.md` }),
        redactSecrets(readmeTxt),
      ]);
      audits.readme = {
        verdict: readmeScan.verdict,
        risk_score: readmeScan.risk_score,
        finding_count: readmeScan.finding_count,
        findings: readmeScan.findings.slice(0, 10),
        leaked_secrets_count: readmeSecrets.redacted_count,
      };
      totalScore += readmeScan.risk_score + readmeSecrets.redacted_count * 25;
    }

    if (skillTxt) {
      const skillScan = await scanSkillMarkdown(skillTxt, { sourceName: `${repo}/SKILL.md` });
      audits.skill_md = {
        verdict: skillScan.verdict,
        risk_score: skillScan.risk_score,
        safe_to_ingest: skillScan.safe_to_ingest,
        findings: skillScan.findings.slice(0, 10),
      };
      totalScore += skillScan.risk_score;
    }

    let cveReport = null;
    if (pkgTxt) {
      try {
        const parsedPkg = JSON.parse(pkgTxt);
        const pkgScan = await scanPackageManifest(parsedPkg);
        audits.package_json = {
          verdict: pkgScan.verdict,
          risk_score: pkgScan.risk_score,
          safe_to_install: pkgScan.safe_to_install,
          finding_count: pkgScan.finding_count,
          findings: pkgScan.findings.slice(0, 10),
        };
        totalScore += pkgScan.risk_score;

        const allDeps = {
          ...(parsedPkg.dependencies || {}),
          ...(parsedPkg.devDependencies || {}),
        };
        const depQueries = Object.entries(allDeps)
          .slice(0, 25)
          .map(([name, ver]) => {
            const cleanVer = String(ver || "").replace(/^[\^~>=<=\s]+/, "").split(" ")[0];
            return {
              package: { ecosystem: "npm", name },
              ...(/^\d+\.\d+\.\d+/.test(cleanVer) ? { version: cleanVer } : {}),
            };
          });

        if (depQueries.length > 0) {
          const osvRes = await fetchJsonWithTimeout(
            fetchFn,
            "https://api.osv.dev/v1/querybatch",
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ queries: depQueries }),
            },
            5000
          ).catch(() => null);
          const hits = [];
          (osvRes?.results || []).forEach((r, idx) => {
            if (Array.isArray(r?.vulns) && r.vulns.length > 0) {
              hits.push({
                package: depQueries[idx].package.name,
                vuln_ids: r.vulns.slice(0, 5).map((v) => v.id),
                count: r.vulns.length,
              });
            }
          });
          cveReport = { packages_queried: depQueries.length, vulnerable_packages: hits };
          totalScore += hits.length * 15;
        }
      } catch {
        audits.package_json = { error: "invalid_json" };
      }
    }

    if (mcpTxt) {
      try {
        const mcpScan = await scanMcpManifest(JSON.parse(mcpTxt));
        audits.mcp_manifest = {
          verdict: mcpScan.verdict,
          risk_score: mcpScan.risk_score,
          finding_count: mcpScan.finding_count,
        };
        totalScore += mcpScan.risk_score;
      } catch {
        // Ignore malformed optional file
      }
    }

    const clampedScore = Math.min(100, totalScore);
    const verdict = clampedScore >= 50 ? "CRITICAL" : clampedScore >= 20 ? "CAUTION" : "SAFE";

    return {
      engine: "repo-security-bundle",
      source_mode: repoMeta || readmeTxt || pkgTxt ? "live" : "repo_unreachable",
      fetched_at: new Date().toISOString(),
      repo,
      ref: defaultBranch,
      repo_metadata: repoMeta
        ? {
            stars: repoMeta.stargazers_count,
            forks: repoMeta.forks_count,
            open_issues: repoMeta.open_issues_count,
            archived: repoMeta.archived,
            license: repoMeta.license?.spdx_id || null,
            pushed_at: repoMeta.pushed_at,
          }
        : null,
      verdict,
      risk_score: clampedScore,
      files_inspected: Object.keys(audits),
      audits,
      osv_cves: cveReport,
    };
  }

  function validateContractDossierBody(parsed) {
    if (!parsed?.isJson || !parsed.body || typeof parsed.body !== "object") {
      return {
        status: 400,
        error: "invalid_input",
        message: "JSON body with EVM contract 'address' is required.",
      };
    }
    const addr = String(parsed.body.address || "").trim();
    if (!EVM_ADDRESS_RE.test(addr)) {
      return {
        status: 400,
        error: "invalid_address",
        message: "Field 'address' must be a valid 0x-prefixed 40-hex EVM address.",
      };
    }
    const chain = String(parsed.body.chain || "base").trim().toLowerCase();
    if (!BUNDLE_CHAINS[chain]) {
      return {
        status: 400,
        error: "unsupported_chain",
        message: `Unsupported chain '${chain}'.`,
      };
    }
    if (parsed.body.protocol && !PROTOCOL_SLUG_RE.test(String(parsed.body.protocol).trim())) {
      return {
        status: 400,
        error: "invalid_protocol",
        message: "Optional 'protocol' must be a valid DeFiLlama slug (letters, digits, hyphens).",
      };
    }
    return null;
  }

  async function executeContractTrustDossier(parsed, fetchFn) {
    const address = String(parsed.body.address || "").trim();
    const addressLower = address.toLowerCase();
    const chainKey = String(parsed.body.chain || "base").trim().toLowerCase();
    const chainCfg = BUNDLE_CHAINS[chainKey];
    const protocolSlug = String(parsed.body.protocol || "").trim().toLowerCase();

    const [gpTokRes, gpAddrRes, hpRes, dsRes, sourcifyRes, llamaRes] = await Promise.allSettled([
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.gopluslabs.io/api/v1/token_security/${chainCfg.chainId}?contract_addresses=${addressLower}`,
        {},
        5000
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.gopluslabs.io/api/v1/address_security/${address}?chain_id=${chainCfg.chainId}`,
        {},
        4500
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.honeypot.is/v2/IsHoneypot?address=${address}&chainID=${chainCfg.chainId}`,
        {},
        5000
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://api.dexscreener.com/latest/dex/tokens/${address}`,
        {},
        4500
      ),
      fetchJsonWithTimeout(
        fetchFn,
        `https://sourcify.dev/server/v2/contract/${chainCfg.chainId}/${address}`,
        {},
        4500
      ),
      protocolSlug
        ? fetchJsonWithTimeout(
            fetchFn,
            `https://api.llama.fi/tvl/${encodeURIComponent(protocolSlug)}`,
            {},
            4500
          )
        : Promise.resolve(null),
    ]);

    const gpTok =
      gpTokRes.status === "fulfilled" && gpTokRes.value?.result
        ? gpTokRes.value.result[addressLower] || Object.values(gpTokRes.value.result)[0] || null
        : null;
    const gpAddr =
      gpAddrRes.status === "fulfilled" && gpAddrRes.value?.result ? gpAddrRes.value.result : null;
    const hp = hpRes.status === "fulfilled" ? hpRes.value : null;
    const pairs =
      dsRes.status === "fulfilled" && Array.isArray(dsRes.value?.pairs)
        ? dsRes.value.pairs
            .filter((p) => String(p.chainId || "").toLowerCase() === chainCfg.dsId)
            .sort((a, b) => Number(b?.liquidity?.usd || 0) - Number(a?.liquidity?.usd || 0))
        : [];
    const topPair = pairs[0] || null;
    const sourcifyData = sourcifyRes.status === "fulfilled" ? sourcifyRes.value : null;
    const llamaData = llamaRes.status === "fulfilled" ? llamaRes.value : null;

    const flags = [];
    let score = 0;
    const isHoneypot = gpTok?.is_honeypot === "1" || hp?.honeypotResult?.isHoneypot === true;
    if (isHoneypot) {
      flags.push("HONEYPOT");
      score += 75;
    }
    if (gpTok?.is_mintable === "1") {
      flags.push("MINTABLE_SUPPLY");
      score += 15;
    }
    if (gpTok?.can_take_back_ownership === "1") {
      flags.push("RECLAIMABLE_OWNERSHIP");
      score += 25;
    }
    if (gpTok?.is_proxy === "1" || hp?.contractCode?.isProxy === true) {
      flags.push("UPGRADEABLE_PROXY");
      score += 10;
    }
    const sourcifyStatus = sourcifyData?.match || sourcifyData?.runtimeMatch || sourcifyData?.chainIds?.[0]?.status || null;
    const sourcifyVerified =
      sourcifyStatus === "exact_match" ||
      sourcifyStatus === "partial_match" ||
      sourcifyStatus === "perfect" ||
      sourcifyStatus === "partial";
    if (gpTok?.is_open_source === "0" && !sourcifyVerified) {
      flags.push("UNVERIFIED_SOURCE");
      score += 20;
    }
    const addrFlags = gpAddr
      ? Object.entries(gpAddr)
          .filter(([, v]) => v === "1")
          .map(([k]) => k)
      : [];
    if (addrFlags.length > 0) {
      flags.push(...addrFlags.map((f) => `ADDR_${f.toUpperCase()}`));
      score += 40;
    }

    const clamped = Math.min(100, score);
    const verdict = clamped >= 50 ? "DANGER" : clamped >= 20 ? "CAUTION" : "SAFE";

    return {
      engine: "contract-trust-dossier",
      source_mode: gpTok || hp || sourcifyData ? "live" : "partial_live",
      fetched_at: new Date().toISOString(),
      chain: chainKey,
      chain_id: chainCfg.chainId,
      address,
      verdict,
      risk_score: clamped,
      flags,
      verification: {
        sourcify_status: sourcifyStatus,
        goplus_open_source: gpTok?.is_open_source === "1",
        honeypot_open_source: hp?.contractCode?.openSource ?? null,
        is_proxy: gpTok?.is_proxy === "1" || hp?.contractCode?.isProxy === true,
        owner_address: gpTok?.owner_address || null,
        creator_address: gpTok?.creator_address || null,
      },
      market: topPair
        ? {
            dex: topPair.dexId,
            price_usd: topPair.priceUsd ? Number(topPair.priceUsd) : null,
            liquidity_usd: roundTo(Number(topPair.liquidity?.usd || 0), 2),
            fdv_usd: topPair.fdv ? Math.round(Number(topPair.fdv)) : null,
            pair_count: pairs.length,
          }
        : null,
      protocol_tvl:
        typeof llamaData === "number"
          ? { slug: protocolSlug, current_tvl_usd: Math.round(llamaData) }
          : llamaData
          ? {
              slug: protocolSlug,
              name: llamaData.name || protocolSlug,
              category: llamaData.category || null,
              current_tvl_usd: Math.round(
                Number(
                  llamaData.currentChainTvls?.[
                    chainCfg.dsId.charAt(0).toUpperCase() + chainCfg.dsId.slice(1)
                  ] ??
                    llamaData.tvl?.at?.(-1)?.totalLiquidityUSD ??
                    0
                )
              ),
            }
          : null,
    };
  }

  const V4_PAID_ROUTES = {
    "/v1/batch-token-shield": {
      path: "/v1/batch-token-shield",
      method: "POST",
      priceUnits: BATCH_PRICE_USDC_UNITS,
      category: "security",
      title: "Batch Multi-Token Rug & Honeypot Sweep (Up to 25 Tokens)",
      description:
        "High-throughput ($0.10 USDC) batch safety sweep for 1-25 EVM tokens combining GoPlus Token Security, Honeypot.is simulation, and DexScreener liquidity in a single call.",
      tags: ["security", "batch", "honeypot", "base", "x402"],
      requestSchema: {
        type: "object",
        properties: {
          addresses: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            maxItems: 25,
            description: "Array of 1-25 0x-prefixed EVM token contract addresses.",
          },
          chain: {
            type: "string",
            description: "Target chain: base (default), ethereum, arbitrum, optimism, polygon, bsc, avalanche.",
          },
        },
        required: ["addresses"],
      },
      requestExample: {
        chain: "base",
        addresses: [
          "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
          "0x4200000000000000000000000000000000000006",
        ],
      },
      exampleOutput: {
        engine: "batch-token-shield",
        source_mode: "live",
        summary: { total_scanned: 2, safe: 2, caution: 0, danger: 0 },
      },
      validateBody: validateBatchTokenBody,
      executePost: executeBatchTokenShield,
    },
    "/v1/repo-security-bundle": {
      path: "/v1/repo-security-bundle",
      method: "POST",
      priceUnits: REPO_BUNDLE_PRICE_USDC_UNITS,
      category: "security",
      title: "Full GitHub Repo Supply-Chain, Secrets & OSV CVE Audit",
      description:
        "Comprehensive ($0.25 USDC) repository security dossier auditing README.md, SKILL.md, package.json lifecycle hooks, leaked API keys/secrets, MCP manifests, and OSV.dev npm CVEs in one call.",
      tags: ["security", "github", "cve", "supply-chain", "x402"],
      requestSchema: {
        type: "object",
        properties: {
          repo: {
            type: "string",
            description: "Public GitHub repository slug in 'owner/name' format.",
          },
          ref: {
            type: "string",
            description: "Optional branch or tag (defaults to repository default branch).",
          },
        },
        required: ["repo"],
      },
      requestExample: {
        repo: "coinbase/x402",
      },
      exampleOutput: {
        engine: "repo-security-bundle",
        source_mode: "live",
        repo: "coinbase/x402",
        verdict: "SAFE",
        risk_score: 0,
      },
      validateBody: validateRepoBundleBody,
      executePost: executeRepoSecurityBundle,
    },
    "/v1/contract-trust-dossier": {
      path: "/v1/contract-trust-dossier",
      method: "POST",
      priceUnits: DOSSIER_PRICE_USDC_UNITS,
      category: "security",
      title: "Smart-Contract Trust, Sourcify Verification & TVL Dossier",
      description:
        "Deep ($0.50 USDC) smart-contract due-diligence dossier fusing GoPlus token/address security, Honeypot.is simulation, Sourcify source verification, DexScreener liquidity, and DeFiLlama TVL.",
      tags: ["security", "audit", "sourcify", "defi", "x402"],
      requestSchema: {
        type: "object",
        properties: {
          address: {
            type: "string",
            description: "0x-prefixed EVM smart contract address.",
          },
          chain: {
            type: "string",
            description: "Target EVM chain (default base).",
          },
          protocol: {
            type: "string",
            description: "Optional DeFiLlama protocol slug (e.g. aave-v3) for live TVL lookup.",
          },
        },
        required: ["address"],
      },
      requestExample: {
        address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
        chain: "base",
      },
      exampleOutput: {
        engine: "contract-trust-dossier",
        source_mode: "live",
        chain: "base",
        verdict: "SAFE",
        risk_score: 0,
      },
      validateBody: validateContractDossierBody,
      executePost: executeContractTrustDossier,
    },
  };

  return { V4_PAID_ROUTES };
}
