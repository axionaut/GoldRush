import test from "node:test";
import assert from "node:assert/strict";
import worker, {
  BASE_NETWORK_CAIP2,
  BASE_NETWORK_V1,
  DEFAULT_FACILITATOR_URL,
  DEFAULT_PRICE_USDC_UNITS,
  FOUR02_INDEX_VERIFY_HASH,
  FOUR02_INDEX_VERIFY_PATH,
  MICRO_PRICE_USDC_UNITS,
  PAID_ROUTES,
  UNCONFIGURED_PAY_TO_PLACEHOLDER,
  USDC_BASE_ADDRESS,
  createHandler,
  decodeBase64Json,
  encodeBase64Json,
} from "./worker.mjs";

const TEST_PAY_TO = "0x1111111111111111111111111111111111111111";
const TEST_PAYER = "0x2222222222222222222222222222222222222222";
const TEST_TX =
  "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function makeRequest(path, { method = "GET", headers = {} } = {}) {
  return new Request(`https://api.goldrush.example.com${path}`, {
    method,
    headers,
  });
}

function makeEnv(overrides = {}) {
  return {
    PAY_TO_ADDRESS: TEST_PAY_TO,
    FACILITATOR_URL: DEFAULT_FACILITATOR_URL,
    ...overrides,
  };
}

function makeSamplePaymentPayload(overrides = {}) {
  return {
    x402Version: 2,
    accepted: {
      scheme: "exact",
      network: BASE_NETWORK_CAIP2,
      amount: DEFAULT_PRICE_USDC_UNITS,
      asset: USDC_BASE_ADDRESS,
      payTo: TEST_PAY_TO,
      maxTimeoutSeconds: 300,
      extra: {
        name: "USD Coin",
        version: "2",
      },
    },
    payload: {
      signature: "0xdeadbeef",
      authorization: {
        from: TEST_PAYER,
        to: TEST_PAY_TO,
        value: DEFAULT_PRICE_USDC_UNITS,
        validAfter: "0",
        validBefore: "9999999999",
        nonce:
          "0x0000000000000000000000000000000000000000000000000000000000000001",
      },
    },
    ...overrides,
  };
}

function createMockFetch({
  verifyResponse = { status: 200, body: { isValid: true, payer: TEST_PAYER } },
  settleResponse = {
    status: 200,
    body: {
      success: true,
      transaction: TEST_TX,
      network: BASE_NETWORK_CAIP2,
      payer: TEST_PAYER,
    },
  },
  upstreamMode = "live",
  calls = [],
} = {}) {
  return async function mockFetch(url, init = {}) {
    const urlStr = String(url);
    const parsedBody = init.body ? JSON.parse(init.body) : null;
    calls.push({
      url: urlStr,
      method: init.method || "GET",
      headers: init.headers || {},
      body: parsedBody,
    });

    if (urlStr.endsWith("/verify")) {
      if (verifyResponse instanceof Error) throw verifyResponse;
      return new Response(JSON.stringify(verifyResponse.body), {
        status: verifyResponse.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (urlStr.endsWith("/settle")) {
      if (settleResponse instanceof Error) throw settleResponse;
      return new Response(JSON.stringify(settleResponse.body), {
        status: settleResponse.status,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (upstreamMode === "fail") {
      return new Response("upstream error", { status: 503 });
    }

    if (urlStr.includes("api.bybit.com/v5/market/tickers")) {
      return new Response(
        JSON.stringify({
          result: {
            list: [
              {
                symbol: "SOLUSDT",
                fundingRate: "0.0012",
                markPrice: "58.0",
                turnover24h: "5000000",
              },
            ],
          },
        }),
        { status: 200 }
      );
    }

    if (urlStr.includes("api.hyperliquid.xyz/info")) {
      if (parsedBody?.type === "metaAndAssetCtxs") {
        return new Response(
          JSON.stringify([
            { universe: [{ name: "ETH" }] },
            [{ funding: "0.00015", markPx: "1410.0", dayNtlVlm: "9000000" }],
          ]),
          { status: 200 }
        );
      }
      if (parsedBody?.type === "allMids") {
        return new Response(
          JSON.stringify({ BTC: "45000", ETH: "1410", SOL: "58.0", LINK: "7.60" }),
          { status: 200 }
        );
      }
    }

    if (urlStr.includes("api.coinbase.com/v2/exchange-rates")) {
      return new Response(
        JSON.stringify({
          data: {
            currency: "USD",
            rates: { INR: "92.98" },
          },
        }),
        { status: 200 }
      );
    }

    if (urlStr.includes("yields.llama.fi/pools")) {
      return new Response(
        JSON.stringify({
          data: [
            {
              project: "veranta",
              chain: "Base",
              symbol: "USDC",
              stablecoin: true,
              tvlUsd: 9500000,
              apyBase: 14.5,
              apy: 14.5,
              pool: "pool-base-usdc",
            },
          ],
        }),
        { status: 200 }
      );
    }

    if (urlStr.includes("api.exchange.coinbase.com/products/")) {
      if (urlStr.includes("ETH-USD")) {
        return new Response(JSON.stringify({ bid: "1405", ask: "1407" }), {
          status: 200,
        });
      }
      if (urlStr.includes("POL-USD")) {
        return new Response(JSON.stringify({ bid: "0.061", ask: "0.062" }), {
          status: 200,
        });
      }
      if (urlStr.includes("SOL-USD")) {
        return new Response(JSON.stringify({ bid: "57.80", ask: "57.90" }), {
          status: 200,
        });
      }
      if (urlStr.includes("LINK-USD")) {
        return new Response(JSON.stringify({ bid: "7.54", ask: "7.56" }), {
          status: 200,
        });
      }
      return new Response(JSON.stringify({ bid: "44900", ask: "44920" }), {
        status: 200,
      });
    }

    if (urlStr.includes("api.kraken.com/0/public/Ticker")) {
      return new Response(
        JSON.stringify({
          result: {
            XBTUSD: { b: ["44910"], a: ["44915"] },
            ETHUSD: { b: ["1406"], a: ["1408"] },
            SOLUSD: { b: ["57.75"], a: ["57.85"] },
            LINKUSD: { b: ["7.56"], a: ["7.57"] },
            USDCUSD: { b: ["0.9997"], a: ["0.9998"] },
          },
        }),
        { status: 200 }
      );
    }

    if (parsedBody?.jsonrpc === "2.0") {
      if (parsedBody.method === "eth_gasPrice") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0x5b8d80" }), {
          status: 200,
        });
      }
      if (parsedBody.method === "eth_blockNumber") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 2, result: "0x3f40000" }), {
          status: 200,
        });
      }
      if (parsedBody.method === "eth_getBalance") {
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", id: 1, result: "0xde0b6b3a7640000" }),
          { status: 200 }
        );
      }
      if (parsedBody.method === "eth_call") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 2,
            result:
              "0x0000000000000000000000000000000000000000000000000000000000989680",
          }),
          { status: 200 }
        );
      }
    }

    return new Response("not found", { status: 404 });
  };
}

test("GET /health and GET / return free discovery metadata and payTo configuration status", async () => {
  const healthRes = await worker.fetch(makeRequest("/health"), makeEnv());
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.x402Version, 2);
  assert.equal(health.network, BASE_NETWORK_CAIP2);
  assert.equal(health.asset, USDC_BASE_ADDRESS);
  assert.equal(health.priceUsd, "0.005");
  assert.equal(health.amount, "5000");
  assert.equal(health.payToConfigured, true);
  assert.equal(health.payTo, TEST_PAY_TO);

  const manifestRes = await worker.fetch(makeRequest("/"), makeEnv());
  assert.equal(manifestRes.status, 200);
  const manifest = await manifestRes.json();
  assert.equal(manifest.resources.length, Object.keys(PAID_ROUTES).length);
  assert.equal(manifest.pricing.minAmount, MICRO_PRICE_USDC_UNITS);
  assert.equal(manifest.pricing.maxAmount, DEFAULT_PRICE_USDC_UNITS);
  assert.equal(manifest.pricing.minPriceUsd, "0.001000");
  assert.equal(manifest.pricing.maxPriceUsd, "0.005000");
  for (const item of manifest.resources) {
    const pathname = new URL(item.url).pathname;
    const expectedAmount = PAID_ROUTES[pathname].priceUnits;
    assert.equal(item.x402Version, 2);
    assert.equal(item.accepts[0].network, BASE_NETWORK_CAIP2);
    assert.equal(item.accepts[0].asset, USDC_BASE_ADDRESS);
    assert.equal(item.accepts[0].amount, expectedAmount);
    assert.equal(item.accepts[0].payTo, TEST_PAY_TO);
    assert.equal(item.extensions.bazaar.info.discoverable, true);
    assert.equal(
      item.extensions.bazaar.schema.$schema,
      "https://json-schema.org/draft/2020-12/schema"
    );
  }

  const wellKnownRes = await worker.fetch(makeRequest("/.well-known/x402"), makeEnv());
  assert.equal(wellKnownRes.status, 200);
  const wellKnown = await wellKnownRes.json();
  assert.equal(wellKnown.resources.length, Object.keys(PAID_ROUTES).length);
  assert.equal(wellKnown.pricing.tiers.utility.amount, "1000");
  assert.equal(wellKnown.pricing.tiers.utility.priceUsd, "0.001000");
  assert.equal(wellKnown.pricing.tiers.telemetry.amount, "5000");
  assert.equal(wellKnown.pricing.tiers.telemetry.priceUsd, "0.005000");
  for (const item of wellKnown.resources) {
    const pathname = new URL(item.url).pathname;
    assert.equal(item.url, item.resource);
    assert.equal(item.accepts[0].amount, PAID_ROUTES[pathname].priceUnits);
    assert.equal(item.metadata.provider, "GoldRush");
    assert.ok(item.metadata.category);
  }

  const openApiRes = await worker.fetch(makeRequest("/openapi.json"), makeEnv());
  assert.equal(openApiRes.status, 200);
  const openApi = await openApiRes.json();
  assert.equal(openApi.openapi, "3.1.0");
  assert.equal(openApi.info.title, "GoldRush x402 Telemetry API");
  assert.ok(openApi.info["x-guidance"]);
  assert.equal(openApi.servers[0].url, "https://api.goldrush.example.com");
  assert.deepEqual(openApi.paths["/health"].get.security, []);
  for (const path of Object.keys(PAID_ROUTES)) {
    const op = openApi.paths[path]?.get;
    const expectedUsd =
      PAID_ROUTES[path].priceUnits === "1000" ? "0.001000" : "0.005000";
    assert.ok(op, `OpenAPI must include GET ${path}`);
    assert.equal(op["x-payment-info"].price.mode, "fixed");
    assert.equal(op["x-payment-info"].price.currency, "USD");
    assert.equal(op["x-payment-info"].price.amount, expectedUsd);
    assert.deepEqual(op["x-payment-info"].protocols, [{ x402: {} }]);
    assert.ok(op.responses["200"] && op.responses["402"]);
  }

  const llmsRes = await worker.fetch(makeRequest("/llms.txt"), makeEnv());
  assert.equal(llmsRes.status, 200);
  const llmsText = await llmsRes.text();
  assert.ok(llmsText.includes("/.well-known/x402"));
  assert.ok(llmsText.includes("/openapi.json"));
  assert.ok(llmsText.includes("/v1/funding-arb"));
  assert.ok(llmsText.includes("/v1/price"));
  assert.ok(llmsText.includes("/v1/wallet-balance"));
  assert.ok(llmsText.includes("0.001000"));
  assert.ok(llmsText.includes("1000"));
  assert.ok(llmsText.includes("0.005000"));
  assert.ok(llmsText.includes("5000"));

  const verify402IdxRes = await worker.fetch(
    makeRequest(FOUR02_INDEX_VERIFY_PATH),
    makeEnv()
  );
  assert.equal(verify402IdxRes.status, 200);
  assert.equal(
    verify402IdxRes.headers.get("Content-Type"),
    "text/plain; charset=utf-8"
  );
  assert.equal(await verify402IdxRes.text(), FOUR02_INDEX_VERIFY_HASH);

  const unconfiguredHealth = await worker.fetch(makeRequest("/health"), {});
  const unconfiguredData = await unconfiguredHealth.json();
  assert.equal(unconfiguredData.payToConfigured, false);
  assert.equal(unconfiguredData.payToStatus, "placeholder_unconfigured");
  assert.equal(unconfiguredData.payTo, null);
});

test("OPTIONS, 404, and 405 behave cleanly", async () => {
  const optRes = await worker.fetch(
    makeRequest("/v1/funding-arb", { method: "OPTIONS" }),
    makeEnv()
  );
  assert.equal(optRes.status, 204);
  assert.equal(optRes.headers.get("Access-Control-Allow-Origin"), "*");

  const notFoundRes = await worker.fetch(makeRequest("/v1/nonexistent"), makeEnv());
  assert.equal(notFoundRes.status, 404);

  const methodRes = await worker.fetch(
    makeRequest("/v1/funding-arb", { method: "POST" }),
    makeEnv()
  );
  assert.equal(methodRes.status, 405);
});

test("All paid routes emit compliant x402 v2 402 Payment Required challenges and Bazaar schemas", async () => {
  for (const path of Object.keys(PAID_ROUTES)) {
    const res = await worker.fetch(makeRequest(path), makeEnv());
    assert.equal(res.status, 402, `${path} must return 402`);
    assert.equal(res.statusText, "Payment Required");
    assert.equal(res.headers.get("Cache-Control"), "no-store");

    const exposeHeaders = res.headers.get("Access-Control-Expose-Headers") || "";
    assert.ok(exposeHeaders.includes("PAYMENT-REQUIRED"));
    assert.ok(exposeHeaders.includes("PAYMENT-RESPONSE"));
    assert.equal(exposeHeaders.includes("WWW-Authenticate"), false);
    assert.equal(res.headers.get("WWW-Authenticate"), null);

    const headerEncoded = res.headers.get("PAYMENT-REQUIRED");
    assert.ok(headerEncoded, `${path} must emit PAYMENT-REQUIRED header`);
    const decodedHeader = decodeBase64Json(headerEncoded);
    const body = await res.json();

    assert.deepEqual(decodedHeader, body);
    assert.equal(body.x402Version, 2);
    assert.equal(body.resource.url, `https://api.goldrush.example.com${path}`);
    assert.equal(body.accepts.length, 1);
    assert.deepEqual(body.accepts[0], {
      scheme: "exact",
      network: BASE_NETWORK_CAIP2,
      amount: PAID_ROUTES[path].priceUnits,
      asset: USDC_BASE_ADDRESS,
      payTo: TEST_PAY_TO,
      maxTimeoutSeconds: 300,
      extra: {
        name: "USD Coin",
        version: "2",
      },
    });

    assert.ok(body.extensions?.bazaar?.info?.input);
    assert.ok(body.extensions?.bazaar?.info?.output);
    assert.equal(
      body.extensions?.bazaar?.schema?.$schema,
      "https://json-schema.org/draft/2020-12/schema"
    );
  }
});

test("Unconfigured PAY_TO_ADDRESS serves 402 schema preview but blocks settlement with 503", async () => {
  const challengeRes = await worker.fetch(makeRequest("/v1/l2-gas"), {});
  assert.equal(challengeRes.status, 402);
  assert.equal(
    challengeRes.headers.get("X-GoldRush-PayTo-Status"),
    "placeholder_unconfigured"
  );
  const challenge = await challengeRes.json();
  assert.equal(challenge.accepts[0].payTo, UNCONFIGURED_PAY_TO_PLACEHOLDER);

  const calls = [];
  const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
  const paidAttempt = await handler(
    makeRequest("/v1/l2-gas", {
      headers: {
        "PAYMENT-SIGNATURE": encodeBase64Json(makeSamplePaymentPayload()),
      },
    }),
    {}
  );
  assert.equal(paidAttempt.status, 503);
  const errBody = await paidAttempt.json();
  assert.equal(errBody.error, "pay_to_not_configured");
  assert.equal(calls.length, 0);
});

test("Happy path x402 v2 PAYMENT-SIGNATURE verifies, fetches live telemetry, settles, and sets PAYMENT-RESPONSE", async () => {
  const calls = [];
  const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
  const paymentSig = encodeBase64Json(makeSamplePaymentPayload());

  const res = await handler(
    makeRequest("/v1/funding-arb?min_apy=100&limit=5", {
      headers: { "PAYMENT-SIGNATURE": paymentSig },
    }),
    makeEnv({ PAYAI_API_KEY: "test-payai-key" })
  );

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.engine, "funding-arb");
  assert.equal(body.source_mode, "live");
  assert.ok(body.top_opportunities.length >= 1);
  assert.equal(body.x402.settled, true);
  assert.equal(body.x402.amountUsdc, "0.005");
  assert.equal(body.x402.transaction, TEST_TX);
  assert.equal(body.x402.payer, TEST_PAYER);

  const paymentResponse = decodeBase64Json(res.headers.get("PAYMENT-RESPONSE"));
  assert.equal(paymentResponse.success, true);
  assert.equal(paymentResponse.transaction, TEST_TX);
  assert.equal(res.headers.get("X-PAYMENT-RESPONSE"), res.headers.get("PAYMENT-RESPONSE"));

  const verifyCall = calls.find((c) => c.url.endsWith("/verify"));
  const settleCall = calls.find((c) => c.url.endsWith("/settle"));
  assert.ok(verifyCall, "/verify must be called");
  assert.ok(settleCall, "/settle must be called");
  assert.equal(verifyCall.headers.Authorization, "Bearer test-payai-key");
  assert.equal(verifyCall.body.x402Version, 2);
  assert.deepEqual(
    verifyCall.body.paymentPayload.accepted,
    verifyCall.body.paymentRequirements
  );
  assert.equal(verifyCall.body.paymentRequirements.network, BASE_NETWORK_CAIP2);
  assert.equal(verifyCall.body.paymentRequirements.amount, "5000");
  assert.equal(verifyCall.body.paymentRequirements.payTo, TEST_PAY_TO);
  assert.equal(settleCall.body.paymentRequirements.asset, USDC_BASE_ADDRESS);
});

test("Happy path x402 v1 X-PAYMENT compatibility works and maps network to base", async () => {
  const calls = [];
  const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
  const v1Payment = encodeBase64Json(
    makeSamplePaymentPayload({ x402Version: 1, network: BASE_NETWORK_V1 })
  );

  const res = await handler(
    makeRequest("/v1/l2-gas?chain=base", {
      headers: { "X-PAYMENT": v1Payment },
    }),
    makeEnv()
  );

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.engine, "seed-hunter-l2-gas");
  assert.equal(body.source_mode, "live");
  assert.equal(body.chains.base.chain, "base");
  assert.equal(body.x402.x402Version, 1);

  const verifyCall = calls.find((c) => c.url.endsWith("/verify"));
  assert.equal(verifyCall.body.x402Version, 1);
  assert.equal(verifyCall.body.paymentRequirements.network, "base");
  assert.equal(verifyCall.body.paymentRequirements.maxAmountRequired, "5000");
});

test("Upstream timeout falls back cleanly to verified GoldRush snapshot", async () => {
  const handler = createHandler({
    fetchImpl: createMockFetch({ upstreamMode: "fail" }),
  });
  const sig = encodeBase64Json(makeSamplePaymentPayload());

  const defiRes = await handler(
    makeRequest("/v1/defi-yield?chain=Base", {
      headers: { "PAYMENT-SIGNATURE": sig },
    }),
    makeEnv()
  );
  assert.equal(defiRes.status, 200);
  const defiBody = await defiRes.json();
  assert.equal(defiBody.source_mode, "snapshot_fallback");
  assert.ok(defiBody.top_pools.every((p) => p.chain === "Base"));

  const spotRes = await handler(
    makeRequest("/v1/spot-arb?assets=LINK,BTC", {
      headers: { "PAYMENT-SIGNATURE": sig },
    }),
    makeEnv()
  );
  assert.equal(spotRes.status, 200);
  const spotBody = await spotRes.json();
  assert.equal(spotBody.source_mode, "snapshot_fallback");
  assert.equal(spotBody.spreads.length, 2);

  const snapshotRes = await handler(
    makeRequest("/v1/snapshot", {
      headers: { "PAYMENT-SIGNATURE": sig },
    }),
    makeEnv()
  );
  assert.equal(snapshotRes.status, 200);
  const snapshotBody = await snapshotRes.json();
  assert.equal(snapshotBody.engine, "goldrush-unified-snapshot");
  assert.ok(snapshotBody.bounties.active_contests.length > 0);
});

test("Rejection paths: malformed header, wrong network/scheme, failed /verify, pending /settle, and unreachable facilitator", async () => {
  // 1. Malformed PAYMENT-SIGNATURE
  {
    const calls = [];
    const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
    const res = await handler(
      makeRequest("/v1/bounties", {
        headers: { "PAYMENT-SIGNATURE": "not-valid-base64!!!" },
      }),
      makeEnv()
    );
    assert.equal(res.status, 402);
    const body = await res.json();
    assert.equal(body.error, "invalid_payload");
    assert.equal(calls.length, 0);
  }

  // 2. Wrong network / scheme rejected before hitting facilitator
  {
    const calls = [];
    const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
    const wrongNet = encodeBase64Json(
      makeSamplePaymentPayload({ network: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp" })
    );
    const res = await handler(
      makeRequest("/v1/bounties", {
        headers: { "PAYMENT-SIGNATURE": wrongNet },
      }),
      makeEnv()
    );
    assert.equal(res.status, 402);
    const body = await res.json();
    assert.equal(body.error, "invalid_network");
    assert.equal(calls.length, 0);
  }

  // 3. /verify rejects -> 402 and /settle is NEVER called
  {
    const calls = [];
    const handler = createHandler({
      fetchImpl: createMockFetch({
        calls,
        verifyResponse: {
          status: 200,
          body: {
            isValid: false,
            invalidReason: "insufficient_balance",
            invalidMessage: "Payer USDC balance is below 5000",
          },
        },
      }),
    });
    const res = await handler(
      makeRequest("/v1/bounties", {
        headers: {
          "PAYMENT-SIGNATURE": encodeBase64Json(makeSamplePaymentPayload()),
        },
      }),
      makeEnv()
    );
    assert.equal(res.status, 402);
    const body = await res.json();
    assert.equal(body.error, "insufficient_balance");
    assert.equal(calls.filter((c) => c.url.endsWith("/settle")).length, 0);
  }

  // 4. /settle returns settlement_pending -> 402 preserving transaction details
  {
    const handler = createHandler({
      fetchImpl: createMockFetch({
        settleResponse: {
          status: 500,
          body: {
            success: false,
            errorReason: "settlement_pending",
            errorMessage: "Broadcasted tx pending confirmation",
            transaction: TEST_TX,
            network: BASE_NETWORK_CAIP2,
            payer: TEST_PAYER,
          },
        },
      }),
    });
    const res = await handler(
      makeRequest("/v1/bounties", {
        headers: {
          "PAYMENT-SIGNATURE": encodeBase64Json(makeSamplePaymentPayload()),
        },
      }),
      makeEnv()
    );
    assert.equal(res.status, 402);
    const body = await res.json();
    assert.equal(body.error, "settlement_pending");
    assert.equal(body.details.transaction, TEST_TX);
  }

  // 5. Facilitator network error -> 502 facilitator_unreachable
  {
    const handler = createHandler({
      fetchImpl: createMockFetch({
        verifyResponse: new Error("ECONNREFUSED"),
      }),
    });
    const res = await handler(
      makeRequest("/v1/bounties", {
        headers: {
          "PAYMENT-SIGNATURE": encodeBase64Json(makeSamplePaymentPayload()),
        },
      }),
      makeEnv()
    );
    assert.equal(res.status, 502);
    const body = await res.json();
    assert.equal(body.error, "facilitator_unreachable");
  }
});

test("GET /v1/price ($0.001 USDC / 1000 units) returns multi-venue spot, best bid/ask spread, and USD/INR FX with fallback", async () => {
  const calls = [];
  const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
  const challengeRes = await handler(makeRequest("/v1/price"), makeEnv());
  assert.equal(challengeRes.status, 402);
  const challenge = await challengeRes.json();
  assert.equal(challenge.accepts[0].amount, "1000");

  const sig1000 = encodeBase64Json(
    makeSamplePaymentPayload({
      accepted: challenge.accepts[0],
    })
  );

  const liveRes = await handler(
    makeRequest("/v1/price?assets=BTC,ETH,SOL", {
      headers: { "PAYMENT-SIGNATURE": sig1000 },
    }),
    makeEnv()
  );
  assert.equal(liveRes.status, 200);
  const liveBody = await liveRes.json();
  assert.equal(liveBody.engine, "spot-price-fx");
  assert.equal(liveBody.source_mode, "live");
  assert.equal(liveBody.fx.pair, "USD/INR");
  assert.equal(liveBody.fx.rate, 92.98);
  assert.equal(liveBody.fx.source_mode, "live");
  assert.ok(liveBody.assets.BTC.price_usd > 0);
  assert.ok(liveBody.assets.BTC.price_inr > 0);
  assert.ok(liveBody.assets.BTC.best_bid > 0);
  assert.ok(liveBody.assets.BTC.best_ask > 0);
  assert.ok(liveBody.assets.ETH.venues.Coinbase);
  assert.ok(liveBody.assets.SOL.venues.Kraken);
  assert.equal(liveBody.x402.amount, "1000");
  assert.equal(liveBody.x402.amountUsdc, "0.001");

  const verifyCall = calls.find((c) => c.url.endsWith("/verify"));
  assert.equal(verifyCall.body.paymentRequirements.amount, "1000");

  // Upstream fail falls back cleanly to snapshot spot + USD/INR FX
  const fallbackHandler = createHandler({
    fetchImpl: createMockFetch({ upstreamMode: "fail" }),
  });
  const fbRes = await fallbackHandler(
    makeRequest("/v1/price?assets=BTC,ETH,SOL", {
      headers: { "PAYMENT-SIGNATURE": sig1000 },
    }),
    makeEnv()
  );
  assert.equal(fbRes.status, 200);
  const fbBody = await fbRes.json();
  assert.equal(fbBody.source_mode, "snapshot_fallback");
  assert.equal(fbBody.fx.source_mode, "snapshot_fallback");
  assert.ok(fbBody.assets.BTC.price_usd > 0);
  assert.ok(fbBody.assets.SOL.price_inr > 0);
});

test("GET /v1/wallet-balance ($0.001 USDC / 1000 units) returns ETH + USDC balances and validates address/chain cleanly", async () => {
  const calls = [];
  const handler = createHandler({ fetchImpl: createMockFetch({ calls }) });
  const challengeRes = await handler(makeRequest("/v1/wallet-balance"), makeEnv());
  assert.equal(challengeRes.status, 402);
  const challenge = await challengeRes.json();
  assert.equal(challenge.accepts[0].amount, "1000");

  const sig1000 = encodeBase64Json(
    makeSamplePaymentPayload({
      accepted: challenge.accepts[0],
    })
  );

  // Valid single-chain lookup
  const res = await handler(
    makeRequest(
      "/v1/wallet-balance?address=0x57c566173084465f10EeBcf89834D38cF42F8731&chain=base",
      { headers: { "PAYMENT-SIGNATURE": sig1000 } }
    ),
    makeEnv()
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.engine, "wallet-balance");
  assert.equal(body.source_mode, "live");
  assert.equal(body.chain_filter, "base");
  assert.equal(body.balances.base.native_balance, "1");
  assert.equal(body.balances.base.usdc_balance, "10");
  assert.ok(body.balances.base.total_usd > 10);
  assert.equal(body.x402.amount, "1000");
  assert.equal(body.x402.amountUsdc, "0.001");

  // Multi-chain lookup (chain=all)
  const allRes = await handler(
    makeRequest(
      "/v1/wallet-balance?address=0x57c566173084465f10EeBcf89834D38cF42F8731&chain=all",
      { headers: { "PAYMENT-SIGNATURE": sig1000 } }
    ),
    makeEnv()
  );
  assert.equal(allRes.status, 200);
  const allBody = await allRes.json();
  assert.deepEqual(Object.keys(allBody.balances).sort(), [
    "arbitrum",
    "base",
    "ethereum",
    "optimism",
  ]);

  // Missing address after payment -> clean 400 JSON without settling
  const badCalls = [];
  const badHandler = createHandler({ fetchImpl: createMockFetch({ calls: badCalls }) });
  const missingAddrRes = await badHandler(
    makeRequest("/v1/wallet-balance", {
      headers: { "PAYMENT-SIGNATURE": sig1000 },
    }),
    makeEnv()
  );
  assert.equal(missingAddrRes.status, 400);
  const missingAddrBody = await missingAddrRes.json();
  assert.equal(missingAddrBody.error, "invalid_address");
  assert.equal(badCalls.filter((c) => c.url.endsWith("/settle")).length, 0);

  // Invalid address -> clean 400 JSON
  const invalidAddrRes = await badHandler(
    makeRequest("/v1/wallet-balance?address=not-hex", {
      headers: { "PAYMENT-SIGNATURE": sig1000 },
    }),
    makeEnv()
  );
  assert.equal(invalidAddrRes.status, 400);
  assert.equal((await invalidAddrRes.json()).error, "invalid_address");

  // Unsupported chain -> clean 400 JSON
  const badChainRes = await badHandler(
    makeRequest(
      "/v1/wallet-balance?address=0x57c566173084465f10EeBcf89834D38cF42F8731&chain=solana",
      { headers: { "PAYMENT-SIGNATURE": sig1000 } }
    ),
    makeEnv()
  );
  assert.equal(badChainRes.status, 400);
  assert.equal((await badChainRes.json()).error, "unsupported_chain");

  // RPC failure -> graceful rpc_unavailable without 500
  const failHandler = createHandler({
    fetchImpl: createMockFetch({ upstreamMode: "fail" }),
  });
  const rpcFailRes = await failHandler(
    makeRequest(
      "/v1/wallet-balance?address=0x57c566173084465f10EeBcf89834D38cF42F8731&chain=base",
      { headers: { "PAYMENT-SIGNATURE": sig1000 } }
    ),
    makeEnv()
  );
  assert.equal(rpcFailRes.status, 200);
  const rpcFailBody = await rpcFailRes.json();
  assert.equal(rpcFailBody.source_mode, "rpc_unavailable");
  assert.equal(rpcFailBody.balances.base.reachable, false);
});

test(
  "Live PayAI /supported compatibility check confirms eip155:8453, base, exact, and bazaar extension",
  { skip: process.env.VERIFY_LIVE_PAYAI !== "1" },
  async () => {
    const supportedRes = await fetch("https://facilitator.payai.network/supported");
    assert.equal(supportedRes.status, 200);
    const supported = await supportedRes.json();

    const hasV2Base = supported.kinds.some(
      (k) =>
        k.x402Version === 2 &&
        k.scheme === "exact" &&
        k.network === BASE_NETWORK_CAIP2
    );
    const hasV1Base = supported.kinds.some(
      (k) =>
        k.x402Version === 1 &&
        k.scheme === "exact" &&
        k.network === BASE_NETWORK_V1
    );
    assert.equal(hasV2Base, true, "PayAI must support v2 exact eip155:8453");
    assert.equal(hasV1Base, true, "PayAI must support v1 exact base");
    assert.ok(
      supported.extensions.includes("bazaar"),
      "PayAI must support bazaar extension"
    );

    const challengeRes = await worker.fetch(
      makeRequest("/v1/funding-arb"),
      makeEnv()
    );
    assert.equal(challengeRes.status, 402);
    const challenge = await challengeRes.json();
    assert.equal(challenge.accepts[0].network, BASE_NETWORK_CAIP2);
    assert.equal(challenge.accepts[0].scheme, "exact");
    assert.equal(challenge.accepts[0].asset, USDC_BASE_ADDRESS);

    // Confirm live PayAI /verify accepts our exact PaymentRequirements & v2 payload shape
    // (returns 200 with invalid_exact_evm_signature rather than 400 invalid_payment_requirements).
    const verifyRes = await worker.fetch(
      makeRequest("/v1/funding-arb", {
        headers: {
          "PAYMENT-SIGNATURE": encodeBase64Json(
            makeSamplePaymentPayload({ accepted: challenge.accepts[0] })
          ),
        },
      }),
      makeEnv()
    );
    assert.equal(verifyRes.status, 402);
    const verifyErr = await verifyRes.json();
    assert.equal(verifyErr.error, "invalid_exact_evm_signature");
    assert.equal(verifyErr.details.payer, TEST_PAYER);
  }
);
