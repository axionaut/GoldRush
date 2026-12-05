import assert from "node:assert/strict";
import worker from "./worker.js";

function createMockKV() {
  const store = new Map();
  return {
    async get(key) {
      return store.has(key) ? store.get(key).value : null;
    },
    async put(key, value, options = {}) {
      store.set(key, { value: String(value), options });
    },
    async delete(key) {
      store.delete(key);
    },
    _dump() {
      return store;
    },
  };
}

function makeRequest(path, { method = "GET", headers = {}, body } = {}) {
  const init = {
    method,
    headers: { ...headers },
  };
  if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
    if (!init.headers["Content-Type"]) {
      init.headers["Content-Type"] = "application/json";
    }
  }
  return new Request(`https://one-btc-grid.example.com${path}`, init);
}

async function runTests() {
  const TILES_KV = createMockKV();
  const env = {
    TILES_KV,
    WEBHOOK_SECRET: "test-secret",
  };

  // 1. GET /api/tiles initially empty
  {
    const res = await worker.fetch(makeRequest("/api/tiles"), env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.deepEqual(data, []);
  }

  // 2. POST /api/claim valid claim -> 201 with claimId, sats, btc, coords
  let firstClaimId;
  {
    const res = await worker.fetch(
      makeRequest("/api/claim", {
        method: "POST",
        body: {
          x: 10,
          y: 20,
          w: 4,
          h: 5,
          owner: "Satoshi Builder",
          tagline: "Stacking sats permanently",
          url: "https://example.com",
          color: "#f7931a",
          textColor: "#07090e",
          imageUrl: "",
        },
      }),
      env
    );
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(typeof data.claimId, "string");
    assert.ok(data.claimId.length > 0);
    assert.equal(data.sats, 200000);
    assert.equal(data.btc, "0.00200000");
    assert.deepEqual(data.coords, { x: 10, y: 20, w: 4, h: 5 });
    firstClaimId = data.claimId;

    const pendingRaw = await TILES_KV.get(`pending:${firstClaimId}`);
    assert.ok(pendingRaw, "pending claim should be stored in KV");
    assert.equal(TILES_KV._dump().get(`pending:${firstClaimId}`).options.expirationTtl, 3600);
  }

  // 3. POST /api/claim out-of-bounds -> 400
  {
    const res = await worker.fetch(
      makeRequest("/api/claim", {
        method: "POST",
        body: {
          x: 98,
          y: 50,
          w: 5,
          h: 2,
          owner: "Out Of Bounds",
        },
      }),
      env
    );
    assert.equal(res.status, 400);
    const err = await res.json();
    assert.ok(err.error);
  }

  // 4a. POST /api/webhook/lightning unauthorized -> 401
  {
    const resNoHeader = await worker.fetch(
      makeRequest("/api/webhook/lightning", {
        method: "POST",
        body: { claimId: firstClaimId },
      }),
      env
    );
    assert.equal(resNoHeader.status, 401);

    const resWrongHeader = await worker.fetch(
      makeRequest("/api/webhook/lightning", {
        method: "POST",
        headers: { "x-webhook-secret": "wrong-secret" },
        body: { claimId: firstClaimId },
      }),
      env
    );
    assert.equal(resWrongHeader.status, 401);
  }

  // 4b. POST /api/webhook/lightning authorized -> 200 & promotes tile into GET /api/tiles
  {
    const res = await worker.fetch(
      makeRequest("/api/webhook/lightning", {
        method: "POST",
        headers: { Authorization: "Bearer test-secret" },
        body: { claimId: firstClaimId },
      }),
      env
    );
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.tile.x, 10);
    assert.equal(body.tile.y, 20);
    assert.equal(body.tile.w, 4);
    assert.equal(body.tile.h, 5);
    assert.equal(body.tile.owner, "Satoshi Builder");

    const pendingAfter = await TILES_KV.get(`pending:${firstClaimId}`);
    assert.equal(pendingAfter, null, "pending claim should be deleted after promotion");

    const tilesRes = await worker.fetch(makeRequest("/api/tiles"), env);
    assert.equal(tilesRes.status, 200);
    const tiles = await tilesRes.json();
    assert.equal(tiles.length, 1);
    assert.equal(tiles[0].owner, "Satoshi Builder");
  }

  // 5. POST /api/claim overlapping the now-claimed tile -> 409 conflict
  {
    const res = await worker.fetch(
      makeRequest("/api/claim", {
        method: "POST",
        body: {
          x: 12,
          y: 22,
          w: 3,
          h: 3,
          owner: "Overlap Attempt",
        },
      }),
      env
    );
    assert.equal(res.status, 409);
    const err = await res.json();
    assert.ok(err.error);
  }

  // 6. POST /api/webhook/stripe with metadata.claimId and x-webhook-secret header -> 200
  {
    const claimRes = await worker.fetch(
      makeRequest("/api/claim", {
        method: "POST",
        body: {
          x: 0,
          y: 0,
          w: 2,
          h: 2,
          owner: "Stripe Supporter",
          tagline: "Card checkout",
          url: "https://stripe.com",
          color: "#635bff",
          textColor: "#ffffff",
          imageUrl: "",
        },
      }),
      env
    );
    assert.equal(claimRes.status, 201);
    const { claimId: stripeClaimId } = await claimRes.json();

    const hookRes = await worker.fetch(
      makeRequest("/api/webhook/stripe", {
        method: "POST",
        headers: { "x-webhook-secret": "test-secret" },
        body: { metadata: { claimId: stripeClaimId } },
      }),
      env
    );
    assert.equal(hookRes.status, 200);
    const hookData = await hookRes.json();
    assert.equal(hookData.ok, true);
    assert.equal(hookData.tile.owner, "Stripe Supporter");
  }

  // 7. Fallback returns 404 JSON when env.ASSETS is absent, or delegates to env.ASSETS.fetch when present
  {
    const res = await worker.fetch(makeRequest("/nonexistent"), env);
    assert.equal(res.status, 404);

    const assetEnv = {
      ...env,
      ASSETS: {
        async fetch() {
          return new Response("ok-asset", { status: 200 });
        },
      },
    };
    const assetRes = await worker.fetch(makeRequest("/index.html"), assetEnv);
    assert.equal(assetRes.status, 200);
    assert.equal(await assetRes.text(), "ok-asset");
  }

  console.log("All 1 BTC Grid Worker tests passed!");
}

await runTests();
