#!/usr/bin/env node
/**
 * Autonomous Permissionless Nostr Publisher for GoldRush
 * Generates/reuses a local secp256k1 keypair (gitignored) and broadcasts
 * profile metadata (kind:0) + launch note (kind:1) to public Nostr relays.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

// Polyfill WebSocket for Node v20 before nostr-tools uses Relay
globalThis.WebSocket = WebSocket;

import {
  Relay,
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
  nip19,
} from "nostr-tools";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KEY_PATH = path.join(__dirname, "nostr-key.json");

const RELAYS = [
  "wss://relay.damus.io",
  "wss://nos.lol",
  "wss://relay.primal.net",
];

function bytesToHex(bytes) {
  return Buffer.from(bytes).toString("hex");
}

function hexToBytes(hex) {
  return Uint8Array.from(Buffer.from(hex, "hex"));
}

function loadOrCreateKeypair() {
  if (fs.existsSync(KEY_PATH)) {
    const saved = JSON.parse(fs.readFileSync(KEY_PATH, "utf-8"));
    if (saved && saved.skHex) {
      const sk = hexToBytes(saved.skHex);
      const pubkey = getPublicKey(sk);
      return { sk, pubkey, npub: nip19.npubEncode(pubkey) };
    }
  }
  const sk = generateSecretKey();
  const pubkey = getPublicKey(sk);
  const npub = nip19.npubEncode(pubkey);
  fs.writeFileSync(
    KEY_PATH,
    JSON.stringify({ skHex: bytesToHex(sk), pubkey, npub }, null, 2) + "\n",
    "utf-8"
  );
  return { sk, pubkey, npub };
}

async function publishToRelay(url, events, timeoutMs = 9000) {
  let relay = null;
  const timerPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs)
  );

  try {
    relay = await Promise.race([Relay.connect(url), timerPromise]);
    for (const evt of events) {
      await Promise.race([relay.publish(evt), timerPromise]);
    }
    return { url, ok: true, detail: "accepted" };
  } catch (err) {
    return { url, ok: false, detail: err?.message || String(err) };
  } finally {
    try {
      if (relay) relay.close();
    } catch {
      // ignore close errors
    }
  }
}

async function main() {
  const { sk, pubkey, npub } = loadOrCreateKeypair();
  const now = Math.floor(Date.now() / 1000);

  const profileEvent = finalizeEvent(
    {
      kind: 0,
      created_at: now,
      tags: [],
      content: JSON.stringify({
        name: "GoldRush",
        display_name: "GoldRush (Zero-KYC BTC Tools)",
        about:
          "Shipping permissionless, Zero-KYC Bitcoin & Lightning micro-tools toward 1.0 BTC: SlopIndex, 402Gate (L402), TelemetryAudit, RepoLaunchKit, and Bounty Radar.",
        website: "https://axionaut.github.io/GoldRush/",
      }),
    },
    sk
  );

  const noteContent =
    "Shipped 4 permissionless, zero-login tools settled directly over Bitcoin & Lightning (no accounts, no KYC):\n\n" +
    "• SlopIndex — Expose AI marketing soup (0–100%) + export 1200×630 Slop Receipt PNGs: https://axionaut.github.io/GoldRush/tracks/02-slop-index/\n" +
    "• 402Gate — Drop-in HTTP 402 (L402) Lightning paywall proxy for APIs & MCP servers: https://axionaut.github.io/GoldRush/tracks/05-402gate/\n" +
    "• TelemetryAudit — Scan any GitHub repo or package.json for hidden analytics/trackers: https://axionaut.github.io/GoldRush/tracks/06-telemetry-audit/\n" +
    "• Bounty Radar — Live open-source & Lightning sats bounties refreshed every 6h: https://axionaut.github.io/GoldRush/tracks/04-programmatic-assets/bounty-radar-site/\n\n" +
    "#bitcoin #lightning #nostr #L402 #opensource";

  const noteEvent = finalizeEvent(
    {
      kind: 1,
      created_at: now + 1,
      tags: [
        ["t", "bitcoin"],
        ["t", "lightning"],
        ["t", "nostr"],
        ["t", "L402"],
        ["t", "opensource"],
        ["r", "https://axionaut.github.io/GoldRush/"],
      ],
      content: noteContent,
    },
    sk
  );

  console.log(`Nostr Identity : ${npub} (${pubkey})`);
  console.log(`Kind 0 Event ID: ${profileEvent.id}`);
  console.log(`Kind 1 Event ID: ${noteEvent.id}`);

  const results = await Promise.all(
    RELAYS.map((url) => publishToRelay(url, [profileEvent, noteEvent]))
  );

  let acceptedCount = 0;
  for (const r of results) {
    if (r.ok) acceptedCount += 1;
    console.log(`  [${r.ok ? "OK" : "FAIL"}] ${r.url} -> ${r.detail}`);
  }

  if (acceptedCount === 0) {
    console.error("Error: No Nostr relays accepted the events.");
    process.exit(1);
  }
  console.log(`Broadcast succeeded on ${acceptedCount}/${RELAYS.length} relays.`);
  process.exit(0);
}

main();
