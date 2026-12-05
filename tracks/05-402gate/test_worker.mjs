import assert from "node:assert/strict";
import worker, { createL402Token, verifyL402Token } from "./worker.js";

function makeRequest(path, { method = "GET", headers = {}, body } = {}) {
  const init = {
    method,
    headers: { ...headers },
  };
  if (body !== undefined) {
    init.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  return new Request(`https://gate402.example.com${path}`, init);
}

async function runTests() {
  const env = {
    GATE_SECRET: "test-gate-secret-256",
    PRICE_SATS: "250",
    BTC_ADDRESS: "bc1qtestaddress000000000000000000000000000",
    LIGHTNING_ADDRESS: "pay@gate402.example.com",
  };

  // 1. GET /health -> 200 { ok: true, service: "402Gate", protocol: "L402" }
  {
    const res = await worker.fetch(makeRequest("/health"), env);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.service, "402Gate");
    assert.equal(data.protocol, "L402");
  }

  // 2. Unauthenticated GET /v1/data -> 402 with WWW-Authenticate starting with L402 and JSON challenge
  let issuedMacaroon;
  {
    const res = await worker.fetch(makeRequest("/v1/data"), env);
    assert.equal(res.status, 402);
    assert.equal(res.statusText, "Payment Required");

    const wwwAuth = res.headers.get("WWW-Authenticate");
    assert.ok(wwwAuth, "WWW-Authenticate header must be present");
    assert.ok(wwwAuth.startsWith("L402 "), "WWW-Authenticate must start with L402");

    const data = await res.json();
    assert.equal(data.error, "Payment Required");
    assert.equal(data.protocol, "L402");
    assert.equal(data.price_sats, 250);
    assert.equal(data.btc_address, env.BTC_ADDRESS);
    assert.equal(data.lightning_address, env.LIGHTNING_ADDRESS);
    assert.equal(typeof data.macaroon, "string");
    assert.ok(data.macaroon.length > 0);
    assert.ok(data.how_to_pay.includes("Authorization: L402"));
    assert.ok(wwwAuth.includes(`macaroon="${data.macaroon}"`));
    issuedMacaroon = data.macaroon;
  }

  // 3. Invalid Authorization: L402 bad:sig -> 402
  {
    const res = await worker.fetch(
      makeRequest("/v1/data", {
        headers: { Authorization: "L402 bad:sig" },
      }),
      env
    );
    assert.equal(res.status, 402);
    const data = await res.json();
    assert.equal(data.error, "Payment Required");
  }

  // 4. Valid signed L402 token (generated via exported createL402Token) -> 200 { ok: true, proxied: true, path: "/v1/data" }
  {
    const token = await createL402Token(env.GATE_SECRET, issuedMacaroon);
    assert.equal(await verifyL402Token(`L402 ${token}`, env.GATE_SECRET), true);
    assert.equal(await verifyL402Token(`L402 ${token}`, "wrong-secret"), false);

    const res = await worker.fetch(
      makeRequest("/v1/data", {
        headers: { Authorization: `L402 ${token}` },
      }),
      env
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.proxied, true);
    assert.equal(data.path, "/v1/data");
    assert.equal(data.method, "GET");
    assert.equal(data.verified, true);
  }

  // 5. Valid X-402-Token header -> 200
  {
    const token = await createL402Token(env.GATE_SECRET, "macaroon-x402-test");
    const res = await worker.fetch(
      makeRequest("/v1/ai-summary", {
        method: "POST",
        headers: { "X-402-Token": token },
        body: { prompt: "Summarize Bitcoin L402" },
      }),
      env
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.proxied, true);
    assert.equal(data.path, "/v1/ai-summary");
    assert.equal(data.method, "POST");
    assert.equal(data.verified, true);
  }

  console.log("All 5 402Gate worker tests passed.");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
