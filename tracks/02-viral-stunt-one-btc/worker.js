const GRID_SIZE = 100;
const SATS_PER_TILE = 10000;
const SATS_PER_BTC = 100_000_000;
const CLAIMED_TILES_KEY = "claimed_tiles";
const PENDING_TTL_SECONDS = 3600;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function formatBtc(sats) {
  return (sats / SATS_PER_BTC).toFixed(8);
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function isValidBounds(rect) {
  return (
    Number.isInteger(rect.x) &&
    Number.isInteger(rect.y) &&
    Number.isInteger(rect.w) &&
    Number.isInteger(rect.h) &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.x < GRID_SIZE &&
    rect.y < GRID_SIZE &&
    rect.w >= 1 &&
    rect.h >= 1 &&
    rect.x + rect.w <= GRID_SIZE &&
    rect.y + rect.h <= GRID_SIZE
  );
}

function normalizeString(value, fallback = "", maxLen = 200) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

async function getClaimedTiles(env) {
  if (!env || !env.TILES_KV) {
    return [];
  }
  const raw = await env.TILES_KV.get(CLAIMED_TILES_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function constantTimeEqual(provided, expected) {
  if (typeof provided !== "string" || typeof expected !== "string" || !expected) {
    return false;
  }
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  if (typeof crypto.subtle.timingSafeEqual === "function") {
    return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
  }
  const a = new Uint8Array(providedHash);
  const b = new Uint8Array(expectedHash);
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function extractWebhookSecret(request) {
  const headerSecret = request.headers.get("x-webhook-secret");
  if (headerSecret) {
    return headerSecret.trim();
  }
  const auth = request.headers.get("authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

async function readJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function handleGetTiles(env) {
  const tiles = await getClaimedTiles(env);
  return jsonResponse(tiles, 200);
}

async function handlePostClaim(request, env) {
  if (!env || !env.TILES_KV) {
    return jsonResponse({ error: "TILES_KV binding is not configured." }, 503);
  }

  const body = await readJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const coords = {
    x: body.x,
    y: body.y,
    w: body.w,
    h: body.h,
  };

  if (!isValidBounds(coords)) {
    return jsonResponse(
      { error: "Coordinates must be integers within 0..99 and block dimensions must stay within the 100x100 grid." },
      400
    );
  }

  const claimedTiles = await getClaimedTiles(env);
  if (claimedTiles.some((tile) => rectsOverlap(coords, tile))) {
    return jsonResponse({ error: "Selected block overlaps an already claimed tile." }, 409);
  }

  const claimId = crypto.randomUUID();
  const sats = coords.w * coords.h * SATS_PER_TILE;
  const btc = formatBtc(sats);

  const pendingTile = {
    id: `tile-${coords.x}-${coords.y}-${claimId.slice(0, 8)}`,
    x: coords.x,
    y: coords.y,
    w: coords.w,
    h: coords.h,
    owner: normalizeString(body.owner, "Unnamed Builder", 40),
    tagline: normalizeString(body.tagline, "", 100),
    url: normalizeString(body.url, "https://example.com", 300),
    color: normalizeString(body.color, "#f7931a", 32),
    textColor: normalizeString(body.textColor, "#07090e", 32),
    imageUrl: normalizeString(body.imageUrl, "", 500),
  };

  await env.TILES_KV.put(
    `pending:${claimId}`,
    JSON.stringify({
      claimId,
      sats,
      btc,
      tile: pendingTile,
      createdAt: new Date().toISOString(),
    }),
    { expirationTtl: PENDING_TTL_SECONDS }
  );

  return jsonResponse({ claimId, sats, btc, coords }, 201);
}

async function handleWebhook(request, env) {
  if (!env || !env.WEBHOOK_SECRET) {
    return jsonResponse({ error: "Unauthorized: WEBHOOK_SECRET is not configured." }, 401);
  }

  const providedSecret = extractWebhookSecret(request);
  const authorized = await constantTimeEqual(providedSecret, env.WEBHOOK_SECRET);
  if (!authorized) {
    return jsonResponse({ error: "Unauthorized." }, 401);
  }

  if (!env.TILES_KV) {
    return jsonResponse({ error: "TILES_KV binding is not configured." }, 503);
  }

  const body = await readJsonBody(request);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonResponse({ error: "Invalid JSON request body." }, 400);
  }

  const claimId =
    (typeof body.claimId === "string" && body.claimId.trim()) ||
    (body.metadata && typeof body.metadata.claimId === "string" && body.metadata.claimId.trim()) ||
    (body.data &&
      body.data.object &&
      body.data.object.metadata &&
      typeof body.data.object.metadata.claimId === "string" &&
      body.data.object.metadata.claimId.trim()) ||
    "";

  if (!claimId) {
    return jsonResponse({ error: "Missing claimId in webhook payload." }, 400);
  }

  const pendingKey = `pending:${claimId}`;
  const pendingRaw = await env.TILES_KV.get(pendingKey);
  if (!pendingRaw) {
    return jsonResponse({ error: "Pending claim not found or expired." }, 404);
  }

  let pendingRecord;
  try {
    pendingRecord = JSON.parse(pendingRaw);
  } catch {
    return jsonResponse({ error: "Corrupted pending claim record." }, 500);
  }

  const tile = pendingRecord && pendingRecord.tile ? pendingRecord.tile : pendingRecord;
  if (!tile || !isValidBounds(tile)) {
    return jsonResponse({ error: "Invalid pending tile coordinates." }, 400);
  }

  const claimedTiles = await getClaimedTiles(env);
  if (claimedTiles.some((existing) => rectsOverlap(tile, existing))) {
    return jsonResponse({ error: "Conflict: block overlaps an already claimed tile." }, 409);
  }

  const promotedTile = {
    id: tile.id || `tile-${tile.x}-${tile.y}-${claimId.slice(0, 8)}`,
    x: tile.x,
    y: tile.y,
    w: tile.w,
    h: tile.h,
    owner: normalizeString(tile.owner, "Unnamed Builder", 40),
    tagline: normalizeString(tile.tagline, "", 100),
    url: normalizeString(tile.url, "https://example.com", 300),
    color: normalizeString(tile.color, "#f7931a", 32),
    textColor: normalizeString(tile.textColor, "#07090e", 32),
    imageUrl: normalizeString(tile.imageUrl, "", 500),
  };

  const nextTiles = [...claimedTiles, promotedTile];
  await env.TILES_KV.put(CLAIMED_TILES_KEY, JSON.stringify(nextTiles));
  await env.TILES_KV.delete(pendingKey);

  return jsonResponse({ ok: true, tile: promotedTile }, 200);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (pathname === "/api/tiles") {
      if (method !== "GET") {
        return jsonResponse({ error: "Method not allowed." }, 405);
      }
      return handleGetTiles(env);
    }

    if (pathname === "/api/claim") {
      if (method !== "POST") {
        return jsonResponse({ error: "Method not allowed." }, 405);
      }
      return handlePostClaim(request, env);
    }

    if (pathname === "/api/webhook/stripe" || pathname === "/api/webhook/lightning") {
      if (method !== "POST") {
        return jsonResponse({ error: "Method not allowed." }, 405);
      }
      return handleWebhook(request, env);
    }

    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }

    return jsonResponse({ error: "Not found." }, 404);
  },
};
