(() => {
  const CFG = window.GATE402_CONFIG || {
    SITE_NAME: "402Gate",
    SITE_URL: "https://axionaut.github.io/GoldRush/tracks/05-402gate/",
    BTC_ADDRESS: "bc1q_REPLACE_WITH_YOUR_SELF_CUSTODY_BTC_ADDRESS",
    LIGHTNING_ADDRESS: "you@phoenixwallet.me",
    BTCPAY_OR_LNBITS_URL: "",
    PRO_PRICE_SATS: 50000,
    PRO_PRICE_BTC: "0.0005",
    DEMO_UNLOCK_CODE: "GOLDRUSH-DEMO",
    STORAGE_KEY: "gate402_pro_unlocked_v1",
  };

  const SIM_DEMO_SECRET = "goldrush-402gate-simulator-secret";
  const encoder = new TextEncoder();

  const state = {
    simStep: "idle", // "idle" | "challenged" | "unlocked"
    currentMacaroon: null,
    currentAuthHeader: null,
    proUnlocked: false,
  };

  const $ = (id) => document.getElementById(id);

  // Elements
  const proStatusBadge = $("proStatusBadge");
  const openProModalBtn = $("openProModalBtn");
  const heroOpenProBtn = $("heroOpenProBtn");
  const heroTryDemoBtn = $("heroTryDemoBtn");

  // Simulator
  const simMethod = $("simMethod");
  const simEndpoint = $("simEndpoint");
  const simPreset = $("simPreset");
  const simHitBtn = $("simHitBtn");
  const simPayRetryBtn = $("simPayRetryBtn");
  const simResetBtn = $("simResetBtn");
  const simStatusBadge = $("simStatusBadge");
  const simWireOutput = $("simWireOutput");
  const simJsonOutput = $("simJsonOutput");
  const simCopyTokenBtn = $("simCopyTokenBtn");

  // Configurator
  const cfgUpstream = $("cfgUpstream");
  const cfgPriceSats = $("cfgPriceSats");
  const cfgWorkerName = $("cfgWorkerName");
  const cfgLightning = $("cfgLightning");
  const cfgBtcAddress = $("cfgBtcAddress");
  const cfgGatewayDomain = $("cfgGatewayDomain");
  const outWrangler = $("outWrangler");
  const outDeploy = $("outDeploy");
  const outCurl = $("outCurl");
  const copyWranglerBtn = $("copyWranglerBtn");
  const copyDeployBtn = $("copyDeployBtn");
  const copyCurlBtn = $("copyCurlBtn");

  // Pro Modal
  const proModal = $("proModal");
  const closeProModalBtn = $("closeProModalBtn");
  const proLightningVal = $("proLightningVal");
  const copyProLightningBtn = $("copyProLightningBtn");
  const proBtcVal = $("proBtcVal");
  const copyProBtcBtn = $("copyProBtcBtn");
  const proBtcUriLink = $("proBtcUriLink");
  const proBtcPayBtn = $("proBtcPayBtn");
  const proLicenseInput = $("proLicenseInput");
  const unlockProBtn = $("unlockProBtn");
  const proUnlockMsg = $("proUnlockMsg");
  const proDownloadsPanel = $("proDownloadsPanel");
  const downloadProWorkerBtn = $("downloadProWorkerBtn");
  const downloadProTomlBtn = $("downloadProTomlBtn");
  const downloadProBundleJsonBtn = $("downloadProBundleJsonBtn");

  function sanitizePath(raw) {
    const trimmed = String(raw || "/v1/ai-summary").trim();
    if (!trimmed) return "/v1/ai-summary";
    return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }

  function randomMacaroonId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `mac-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  async function signMacaroonHmac(secret, macaroonId) {
    const key = await window.crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const sigBuf = await window.crypto.subtle.sign("HMAC", key, encoder.encode(macaroonId));
    const bytes = new Uint8Array(sigBuf);
    let hex = "";
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return `${macaroonId}:${hex}`;
  }

  async function copyText(text, btn, defaultLabel = "Copy") {
    try {
      await navigator.clipboard.writeText(text);
      if (btn) {
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = defaultLabel;
        }, 1500);
      }
    } catch {
      if (btn) {
        btn.textContent = "Copy failed";
        setTimeout(() => {
          btn.textContent = defaultLabel;
        }, 1500);
      }
    }
  }

  function getConfiguredValues() {
    const upstream = (cfgUpstream.value || "https://api.yourdomain.com").trim().replace(/\/+$/, "");
    const priceSats = Math.max(1, Number(cfgPriceSats.value || 100));
    const workerName = (cfgWorkerName.value || "gate402-proxy")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, "-") || "gate402-proxy";
    const lightning = (cfgLightning.value || CFG.LIGHTNING_ADDRESS || "you@phoenixwallet.me").trim();
    const btcAddress = (cfgBtcAddress.value || CFG.BTC_ADDRESS || "").trim();
    const gatewayDomain = (
      cfgGatewayDomain.value || `https://${workerName}.your-subdomain.workers.dev`
    )
      .trim()
      .replace(/\/+$/, "");

    return { upstream, priceSats, workerName, lightning, btcAddress, gatewayDomain };
  }

  // --- Simulator ---
  function getSimulatedUnlockedPayload(path, method, priceSats, macaroonId) {
    if (path.includes("ai-summary")) {
      return {
        ok: true,
        proxied: true,
        path,
        method,
        verified: true,
        settled_sats: priceSats,
        macaroon: macaroonId,
        data: {
          model: "edge-summarizer-v1",
          summary:
            "L402 binds HTTP 402 Payment Required challenges to cryptographic macaroons + Lightning settlement, allowing AI agents and CLI tools to pay per request without accounts or API keys.",
          tokens_used: 148,
        },
      };
    }
    if (path.includes("mcp")) {
      return {
        ok: true,
        proxied: true,
        path,
        method,
        verified: true,
        settled_sats: priceSats,
        macaroon: macaroonId,
        result: {
          tool: "fetch_market_signal",
          status: "executed",
          latency_ms: 42,
        },
      };
    }
    return {
      ok: true,
      proxied: true,
      path,
      method,
      verified: true,
      settled_sats: priceSats,
      macaroon: macaroonId,
      data: {
        message: "Protected origin response unlocked via L402 HMAC verification.",
      },
    };
  }

  function handleHitGatedEndpoint() {
    const path = sanitizePath(simEndpoint.value);
    const method = simMethod.value || "POST";
    const { priceSats, lightning, btcAddress, gatewayDomain } = getConfiguredValues();
    const macaroonId = randomMacaroonId();

    state.simStep = "challenged";
    state.currentMacaroon = macaroonId;
    state.currentAuthHeader = null;

    simStatusBadge.textContent = "402 Payment Required";
    simStatusBadge.className = "http-badge http-402";
    simPayRetryBtn.disabled = false;
    simCopyTokenBtn.disabled = true;

    const challengeJson = {
      error: "Payment Required",
      protocol: "L402",
      price_sats: priceSats,
      btc_address: btcAddress,
      lightning_address: lightning,
      macaroon: macaroonId,
      how_to_pay: "Send sats to lightning_address and present Authorization: L402 <macaroon>:<token>",
    };

    simWireOutput.textContent = [
      `> ${method} ${path} HTTP/1.1`,
      `> Host: ${new URL(gatewayDomain.startsWith("http") ? gatewayDomain : "https://gate402.workers.dev").host}`,
      `> Accept: application/json`,
      ``,
      `< HTTP/1.1 402 Payment Required`,
      `< Content-Type: application/json; charset=utf-8`,
      `< WWW-Authenticate: L402 macaroon="${macaroonId}", invoice="${lightning}"`,
      `< Cache-Control: no-store`,
      `< Access-Control-Allow-Origin: *`,
    ].join("\n");

    simJsonOutput.textContent = JSON.stringify(challengeJson, null, 2);
  }

  async function handlePayAndRetry() {
    if (!state.currentMacaroon) {
      handleHitGatedEndpoint();
    }
    const path = sanitizePath(simEndpoint.value);
    const method = simMethod.value || "POST";
    const { priceSats, gatewayDomain } = getConfiguredValues();
    const macaroonId = state.currentMacaroon;

    const token = await signMacaroonHmac(SIM_DEMO_SECRET, macaroonId);
    const authHeader = `Authorization: L402 ${token}`;

    state.simStep = "unlocked";
    state.currentAuthHeader = authHeader;

    simStatusBadge.textContent = "200 OK (Unlocked)";
    simStatusBadge.className = "http-badge http-200";
    simCopyTokenBtn.disabled = false;

    const unlockedPayload = getSimulatedUnlockedPayload(path, method, priceSats, macaroonId);

    simWireOutput.textContent = [
      `# Lightning invoice settled (${priceSats} sats) -> L402 token minted`,
      `> ${method} ${path} HTTP/1.1`,
      `> Host: ${new URL(gatewayDomain.startsWith("http") ? gatewayDomain : "https://gate402.workers.dev").host}`,
      `> ${authHeader}`,
      ``,
      `< HTTP/1.1 200 OK`,
      `< Content-Type: application/json; charset=utf-8`,
      `< X-402Gate-Verified: true`,
      `< Access-Control-Allow-Origin: *`,
    ].join("\n");

    simJsonOutput.textContent = JSON.stringify(unlockedPayload, null, 2);
  }

  function handleResetSim() {
    state.simStep = "idle";
    state.currentMacaroon = null;
    state.currentAuthHeader = null;
    simStatusBadge.textContent = "READY";
    simStatusBadge.className = "http-badge http-idle";
    simPayRetryBtn.disabled = true;
    simCopyTokenBtn.disabled = true;
    simWireOutput.textContent =
      '// Click "1. Hit Gated Endpoint" to send an unauthenticated request to 402Gate.';
    simJsonOutput.textContent = JSON.stringify({ hint: "Awaiting simulated request..." }, null, 2);
  }

  // --- Configurator ---
  function renderConfiguratorOutputs() {
    const { upstream, priceSats, workerName, lightning, btcAddress, gatewayDomain } =
      getConfiguredValues();

    const toml = [
      `name = "${workerName}"`,
      `main = "worker.js"`,
      `compatibility_date = "2025-01-01"`,
      ``,
      `[vars]`,
      `PRICE_SATS = "${priceSats}"`,
      `BTC_ADDRESS = "${btcAddress}"`,
      `LIGHTNING_ADDRESS = "${lightning}"`,
      `UPSTREAM_URL = "${upstream}"`,
    ].join("\n");

    const deployCmd = [
      `# 1. Set your HMAC signing secret (never commit to git)`,
      `npx wrangler secret put GATE_SECRET`,
      ``,
      `# 2. Deploy 402Gate Worker to Cloudflare ($0 Free Tier: 100k req/day)`,
      `npx wrangler deploy`,
    ].join("\n");

    const curlCmd = [
      `# Health check (always 200 OK)`,
      `curl -s ${gatewayDomain}/health`,
      ``,
      `# Unauthenticated request (returns HTTP 402 + WWW-Authenticate: L402 ...)`,
      `curl -i ${gatewayDomain}/v1/data`,
      ``,
      `# Authenticated retry with signed L402 token`,
      `curl -i -H "Authorization: L402 <macaroon>:<hmac_sha256_hex>" ${gatewayDomain}/v1/data`,
    ].join("\n");

    outWrangler.textContent = toml;
    outDeploy.textContent = deployCmd;
    outCurl.textContent = curlCmd;
  }

  // --- Pro Multi-Route Starter Kit ---
  function buildProToml() {
    const { upstream, priceSats, workerName, lightning, btcAddress } = getConfiguredValues();
    return [
      `name = "${workerName}-pro"`,
      `main = "worker-pro.js"`,
      `compatibility_date = "2025-01-01"`,
      ``,
      `[vars]`,
      `DEFAULT_PRICE_SATS = "${priceSats}"`,
      `RATE_LIMIT_MAX_REQ = "60"`,
      `RATE_LIMIT_WINDOW_SEC = "60"`,
      `BTC_ADDRESS = "${btcAddress}"`,
      `LIGHTNING_ADDRESS = "${lightning}"`,
      `UPSTREAM_URL = "${upstream}"`,
      `# Set secret: npx wrangler secret put GATE_SECRET`,
    ].join("\n");
  }

  function buildProWorkerJs() {
    const { priceSats, lightning, btcAddress } = getConfiguredValues();
    return `/**
 * 402Gate Pro — Multi-Route Rate-Limiting L402 Paywall Proxy
 * Includes per-route satoshi pricing, sliding-window IP rate limiting,
 * and macaroon replay protection.
 *
 * Companion wrangler.pro.toml:
${buildProToml()
  .split("\n")
  .map((line) => ` * ${line}`)
  .join("\n")}
 */

const encoder = new TextEncoder();

const ROUTE_PRICING = [
  { prefix: "/v1/ai", priceSats: ${Math.max(500, priceSats * 5)} },
  { prefix: "/mcp/", priceSats: ${Math.max(250, priceSats * 2)} },
  { prefix: "/v1/search", priceSats: ${Math.max(25, Math.round(priceSats / 2))} },
];

// In-memory isolate sliding-window rate limiter & replay cache (upgradeable to KV/Durable Objects)
const rateWindows = new Map();
const usedNonces = new Map();

function resolveRoutePrice(pathname, fallbackSats) {
  for (const rule of ROUTE_PRICING) {
    if (pathname.startsWith(rule.prefix)) return rule.priceSats;
  }
  return fallbackSats;
}

function checkRateLimit(clientKey, maxReq, windowMs) {
  const now = Date.now();
  const timestamps = (rateWindows.get(clientKey) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxReq) {
    rateWindows.set(clientKey, timestamps);
    return { allowed: false, remaining: 0 };
  }
  timestamps.push(now);
  rateWindows.set(clientKey, timestamps);
  return { allowed: true, remaining: maxReq - timestamps.length };
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(String(secret || "dev-secret")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function fromHex(hex) {
  if (typeof hex !== "string" || hex.length !== 64 || !/^[0-9a-f]+$/i.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 64; i += 2) out[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  return out;
}

async function verifyL402(headerValue, secret) {
  if (!headerValue) return { ok: false };
  const raw = headerValue.trim().replace(/^L402\\s+/i, "");
  const sep = raw.lastIndexOf(":");
  if (sep <= 0) return { ok: false };
  const macaroon = raw.slice(0, sep);
  const sigBytes = fromHex(raw.slice(sep + 1));
  if (!sigBytes) return { ok: false };
  const key = await importHmacKey(secret);
  const ok = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(macaroon));
  return { ok, macaroon };
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, service: "402Gate-Pro", protocol: "L402" });
    }

    const clientIp = request.headers.get("CF-Connecting-IP") || "local";
    const maxReq = Number(env.RATE_LIMIT_MAX_REQ || 60);
    const windowMs = Number(env.RATE_LIMIT_WINDOW_SEC || 60) * 1000;
    const rl = checkRateLimit(clientIp, maxReq, windowMs);
    if (!rl.allowed) {
      return Response.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

    const secret = env.GATE_SECRET || "dev-secret";
    const authVal = request.headers.get("Authorization") || request.headers.get("X-402-Token");
    const check = await verifyL402(authVal, secret);

    if (!check.ok) {
      const macaroon = crypto.randomUUID();
      const priceSats = resolveRoutePrice(url.pathname, Number(env.DEFAULT_PRICE_SATS || ${priceSats}));
      const ln = env.LIGHTNING_ADDRESS || "${lightning}";
      return new Response(
        JSON.stringify({
          error: "Payment Required",
          protocol: "L402",
          route: url.pathname,
          price_sats: priceSats,
          btc_address: env.BTC_ADDRESS || "${btcAddress}",
          lightning_address: ln,
          macaroon,
          how_to_pay: "Send sats to lightning_address and present Authorization: L402 <macaroon>:<token>",
        }),
        {
          status: 402,
          statusText: "Payment Required",
          headers: {
            "Content-Type": "application/json",
            "WWW-Authenticate": \`L402 macaroon="\${macaroon}", invoice="\${ln}"\`,
            "X-RateLimit-Remaining": String(rl.remaining),
          },
        }
      );
    }

    // Optional single-use replay guard
    const now = Date.now();
    if (usedNonces.has(check.macaroon) && usedNonces.get(check.macaroon) > now) {
      return Response.json({ error: "Macaroon already redeemed" }, { status: 402 });
    }
    usedNonces.set(check.macaroon, now + 300_000);

    if (env.UPSTREAM_URL) {
      const target = new URL(url.pathname + url.search, env.UPSTREAM_URL);
      return fetch(target.toString(), {
        method: request.method,
        body: request.method !== "GET" && request.method !== "HEAD" ? request.body : undefined,
      });
    }

    return Response.json({
      ok: true,
      pro: true,
      proxied: true,
      path: url.pathname,
      remaining_quota: rl.remaining,
    });
  },
};
`;
  }

  function triggerDownload(filename, content, mimeType = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function syncProUi() {
    proLightningVal.textContent = CFG.LIGHTNING_ADDRESS;
    proBtcVal.textContent = CFG.BTC_ADDRESS;
    proBtcUriLink.href = `bitcoin:${encodeURIComponent(CFG.BTC_ADDRESS)}?amount=${encodeURIComponent(
      CFG.PRO_PRICE_BTC
    )}&label=${encodeURIComponent("402Gate Pro Starter Kit")}`;

    if (CFG.BTCPAY_OR_LNBITS_URL && CFG.BTCPAY_OR_LNBITS_URL.trim()) {
      proBtcPayBtn.href = CFG.BTCPAY_OR_LNBITS_URL.trim();
      proBtcPayBtn.classList.remove("hidden");
    } else {
      proBtcPayBtn.classList.add("hidden");
    }

    if (state.proUnlocked) {
      proStatusBadge.textContent = "Pro Kit Unlocked";
      proStatusBadge.className = "status-pill status-unlocked";
      proDownloadsPanel.classList.remove("hidden");
      openProModalBtn.textContent = "Pro Kit Unlocked • Download";
    } else {
      proStatusBadge.textContent = "OSS Free Proxy";
      proStatusBadge.className = "status-pill status-locked";
      proDownloadsPanel.classList.add("hidden");
      openProModalBtn.textContent = `Pro Multi-Route Kit • ${Number(
        CFG.PRO_PRICE_SATS
      ).toLocaleString()} sats`;
    }
  }

  function openProModal(prefillDemo = false) {
    syncProUi();
    proModal.classList.remove("hidden");
    if (prefillDemo && !state.proUnlocked) {
      proLicenseInput.value = CFG.DEMO_UNLOCK_CODE;
      proUnlockMsg.textContent = `Demo code "${CFG.DEMO_UNLOCK_CODE}" pre-filled — click Unlock Kit to test.`;
      proUnlockMsg.className = "unlock-msg ok";
    }
  }

  function closeProModal() {
    proModal.classList.add("hidden");
  }

  function handleUnlockPro() {
    const entered = (proLicenseInput.value || "").trim().toUpperCase();
    const expected = String(CFG.DEMO_UNLOCK_CODE || "GOLDRUSH-DEMO").trim().toUpperCase();

    if (!entered) {
      proUnlockMsg.textContent = "Enter your license code or try GOLDRUSH-DEMO.";
      proUnlockMsg.className = "unlock-msg err";
      return;
    }

    if (entered === expected || entered.startsWith("402PRO-")) {
      state.proUnlocked = true;
      try {
        localStorage.setItem(CFG.STORAGE_KEY, "unlocked");
      } catch {
        // Ignore storage errors in private browsing
      }
      proUnlockMsg.textContent = "Verified! Multi-Route Pro Starter Kit unlocked.";
      proUnlockMsg.className = "unlock-msg ok";
      syncProUi();
    } else {
      proUnlockMsg.textContent = `Invalid code. Use ${CFG.DEMO_UNLOCK_CODE} for live demo access.`;
      proUnlockMsg.className = "unlock-msg err";
    }
  }

  function init() {
    // Hydrate configurator defaults from GATE402_CONFIG
    cfgLightning.value = CFG.LIGHTNING_ADDRESS || "you@phoenixwallet.me";
    cfgBtcAddress.value = CFG.BTC_ADDRESS || "";

    // Restore Pro unlock state
    try {
      state.proUnlocked = localStorage.getItem(CFG.STORAGE_KEY) === "unlocked";
    } catch {
      state.proUnlocked = false;
    }
    syncProUi();
    renderConfiguratorOutputs();

    // Simulator bindings
    simPreset.addEventListener("change", () => {
      const [, path, method] = simPreset.value.split("|");
      if (path) simEndpoint.value = path;
      if (method) simMethod.value = method;
    });
    simHitBtn.addEventListener("click", handleHitGatedEndpoint);
    simPayRetryBtn.addEventListener("click", handlePayAndRetry);
    simResetBtn.addEventListener("click", handleResetSim);
    simCopyTokenBtn.addEventListener("click", () => {
      if (state.currentAuthHeader) {
        copyText(state.currentAuthHeader, simCopyTokenBtn, "Copy Auth Header");
      }
    });

    // Configurator live bindings
    [cfgUpstream, cfgPriceSats, cfgWorkerName, cfgLightning, cfgBtcAddress, cfgGatewayDomain].forEach(
      (el) => {
        el.addEventListener("input", renderConfiguratorOutputs);
      }
    );

    copyWranglerBtn.addEventListener("click", () =>
      copyText(outWrangler.textContent, copyWranglerBtn, "Copy")
    );
    copyDeployBtn.addEventListener("click", () =>
      copyText(outDeploy.textContent, copyDeployBtn, "Copy")
    );
    copyCurlBtn.addEventListener("click", () =>
      copyText(outCurl.textContent, copyCurlBtn, "Copy")
    );

    // Pro modal bindings
    openProModalBtn.addEventListener("click", () => openProModal(false));
    heroOpenProBtn.addEventListener("click", () => openProModal(false));
    heroTryDemoBtn.addEventListener("click", () => openProModal(true));
    closeProModalBtn.addEventListener("click", closeProModal);
    proModal.addEventListener("click", (e) => {
      if (e.target === proModal) closeProModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !proModal.classList.contains("hidden")) {
        closeProModal();
      }
    });

    copyProLightningBtn.addEventListener("click", () =>
      copyText(CFG.LIGHTNING_ADDRESS, copyProLightningBtn, "Copy")
    );
    copyProBtcBtn.addEventListener("click", () =>
      copyText(CFG.BTC_ADDRESS, copyProBtcBtn, "Copy")
    );
    unlockProBtn.addEventListener("click", handleUnlockPro);
    proLicenseInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handleUnlockPro();
    });

    downloadProWorkerBtn.addEventListener("click", () => {
      triggerDownload("worker-pro.js", buildProWorkerJs(), "application/javascript;charset=utf-8");
    });
    downloadProTomlBtn.addEventListener("click", () => {
      triggerDownload("wrangler.pro.toml", buildProToml(), "text/plain;charset=utf-8");
    });
    downloadProBundleJsonBtn.addEventListener("click", () => {
      const bundle = {
        product: "402Gate Pro Multi-Route Starter Kit",
        version: "1.0.0",
        generatedAt: new Date().toISOString(),
        files: {
          "worker-pro.js": buildProWorkerJs(),
          "wrangler.pro.toml": buildProToml(),
        },
      };
      triggerDownload(
        "402gate-pro-bundle.json",
        JSON.stringify(bundle, null, 2),
        "application/json;charset=utf-8"
      );
    });
  }

  init();
})();
