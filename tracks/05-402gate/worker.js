/**
 * 402Gate — Zero-KYC HTTP 402 Bitcoin Lightning / L402 Paywall Proxy
 * Drop-in Cloudflare Worker reverse proxy using Web Crypto HMAC-SHA256 L402 tokens.
 */

const encoder = new TextEncoder();

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
]);

const STRIPPED_AUTH_HEADERS = new Set(["authorization", "x-402-token"]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, X-402-Token",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};

async function importHmacKey(secret) {
  const keyMaterial = encoder.encode(String(secret || "dev-secret"));
  return crypto.subtle.importKey(
    "raw",
    keyMaterial,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

function toHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function fromHex(hex) {
  if (typeof hex !== "string" || hex.length === 0 || hex.length % 2 !== 0) {
    return null;
  }
  if (!/^[0-9a-f]+$/i.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Mint a signed L402 token formatted as "<macaroonId>:<hmacSha256Hex>".
 */
export async function createL402Token(secret, macaroonId = crypto.randomUUID()) {
  const id = String(macaroonId || "").trim();
  if (!id) {
    throw new Error("macaroonId must be a non-empty string");
  }
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(id));
  return `${id}:${toHex(sig)}`;
}

/**
 * Verify either "L402 <macaroon>:<signature>" or "<macaroon>:<signature>"
 * against HMAC-SHA256 using Web Crypto subtle.verify.
 */
export async function verifyL402Token(headerValue, secret) {
  if (!headerValue || typeof headerValue !== "string") {
    return false;
  }
  const trimmed = headerValue.trim();
  const rawToken = /^L402\s+/i.test(trimmed)
    ? trimmed.replace(/^L402\s+/i, "").trim()
    : trimmed;

  const sepIdx = rawToken.lastIndexOf(":");
  if (sepIdx <= 0 || sepIdx >= rawToken.length - 1) {
    return false;
  }

  const macaroonId = rawToken.slice(0, sepIdx);
  const sigHex = rawToken.slice(sepIdx + 1);
  const sigBytes = fromHex(sigHex);
  if (!sigBytes || sigBytes.length !== 32) {
    return false;
  }

  const key = await importHmacKey(secret);
  return crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(macaroonId));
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

function buildUpstreamUrl(requestUrl, upstreamBase) {
  const incoming = new URL(requestUrl);
  const base = new URL(upstreamBase);
  const basePath = base.pathname.replace(/\/+$/, "");
  const incomingPath = incoming.pathname.startsWith("/")
    ? incoming.pathname
    : `/${incoming.pathname}`;
  base.pathname = `${basePath}${incomingPath}` || "/";
  base.search = incoming.search;
  return base.toString();
}

function buildUpstreamHeaders(incomingHeaders) {
  const headers = new Headers();
  for (const [name, value] of incomingHeaders.entries()) {
    const lower = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || STRIPPED_AUTH_HEADERS.has(lower)) {
      continue;
    }
    headers.set(name, value);
  }
  return headers;
}

async function isAuthorized(request, secret) {
  const authHeader = request.headers.get("Authorization");
  if (authHeader && /^L402\s+/i.test(authHeader.trim())) {
    if (await verifyL402Token(authHeader, secret)) {
      return true;
    }
  }

  const tokenHeader = request.headers.get("X-402-Token");
  if (tokenHeader) {
    if (await verifyL402Token(tokenHeader, secret)) {
      return true;
    }
  }

  return false;
}

export default {
  async fetch(request, env = {}) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return jsonResponse({
        ok: true,
        service: "402Gate",
        protocol: "L402",
      });
    }

    const secret = env?.GATE_SECRET || "dev-secret";
    const authorized = await isAuthorized(request, secret);

    if (!authorized) {
      const macaroonId = crypto.randomUUID();
      const lightningAddress = env?.LIGHTNING_ADDRESS || "";
      const btcAddress = env?.BTC_ADDRESS || "";
      const priceSats = Number(env?.PRICE_SATS || 100);

      return jsonResponse(
        {
          error: "Payment Required",
          protocol: "L402",
          price_sats: priceSats,
          btc_address: btcAddress,
          lightning_address: lightningAddress,
          macaroon: macaroonId,
          how_to_pay:
            "Send sats to lightning_address and present Authorization: L402 <macaroon>:<token>",
        },
        402,
        {
          "WWW-Authenticate": `L402 macaroon="${macaroonId}", invoice="${lightningAddress}"`,
          "Cache-Control": "no-store",
        },
        "Payment Required"
      );
    }

    const upstreamBase = (env?.UPSTREAM_URL || "").trim();
    if (upstreamBase) {
      const targetUrl = buildUpstreamUrl(request.url, upstreamBase);
      const hasBody = request.method !== "GET" && request.method !== "HEAD";
      const upstreamRes = await fetch(targetUrl, {
        method: request.method,
        headers: buildUpstreamHeaders(request.headers),
        body: hasBody ? request.body : undefined,
      });

      const resHeaders = new Headers(upstreamRes.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) {
        resHeaders.set(k, v);
      }

      return new Response(upstreamRes.body, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: resHeaders,
      });
    }

    return jsonResponse({
      ok: true,
      proxied: true,
      path: url.pathname,
      method: request.method,
      verified: true,
    });
  },
};
