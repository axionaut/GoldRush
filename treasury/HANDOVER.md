# GoldRush Treasury Handover & Audit Report

- **Generated (UTC):** `2026-12-05T05:00:33Z`
- **Ledger Updated (UTC):** `2026-12-05T03:51:06Z`
- **Target:** `1.00000000 BTC` (`100,000,000 sats`)

---

## 1. Executive Balance Summary

| Metric | Value |
|---|---|
| **On-Chain BTC** | `0.00000000 BTC` |
| **Lightning / Sats** | `0 sats` (`0.00000000 BTC`) |
| **Direct USD / Bounty Grants** | `$0.00` |
| **USDC** | `0.00 USDC` |
| **Combined BTC Equivalent** | `0.00000000 BTC` (`0 sats`) |
| **Combined USD Equivalent** | `$0.00` |
| **Live BTC/USD Rate Used** | `$44,483.82` (`source: coinbase`) |
| **Progress to 1.00000000 BTC** | `0.00%` |
| **Remaining to Target** | `1.00000000 BTC` (`100,000,000 sats`) |

---

## 2. Configured Central Vault Destinations

Source: [`vault.config.json`](vault.config.json)

| Rail / Destination | Configured Value (Masked) | Status |
|---|---|---|
| On-Chain BTC (`btc_address`) | `bc1p2hkk...tldqew` | READY |
| Lightning (`lightning_address`) | `lno1zrxq...twzasv` | READY |
| BTCPay / LNbits (`btcpay_or_lnbits_url`) | `(empty)` | MISSING |
| Self-Custody USDC (`usdc_address`) | `(empty)` | MISSING |
| Cold Storage (`cold_storage_address`) | `bc1p2hkk...tldqew` | READY |

---

## 3. Breakdown by Track and Payout Rail

### By Track

| Track | Entries | BTC | Sats | USD | USDC | Combined BTC Eq. | Combined USD Eq. |
|---|---:|---:|---:|---:|---:|---:|---:|
| — | 0 | 0.00000000 | 0 | $0.00 | 0.00 | 0.00000000 | $0.00 |

### By Payout Rail

| Rail | Entries | BTC | Sats | USD | USDC | Combined BTC Eq. | Combined USD Eq. |
|---|---:|---:|---:|---:|---:|---:|---:|
| — | 0 | 0.00000000 | 0 | $0.00 | 0.00 | 0.00000000 | $0.00 |

---

## 4. Complete Audit Log

| ID | Timestamp (UTC) | Track | Rail | Amount | Currency | Source / Description | Tx / Proof |
|---|---|---|---|---:|---|---|---|
| — | — | — | — | 0 | — | *No payouts recorded yet* | — |

---

## 5. Self-Custody Sweep & Handover Checklist (Zero-KYC)

1. **Sweep Self-Custodial Lightning Sats to On-Chain BTC:**
   - Sweep accumulated Lightning sats (`0 sats`) from `lno1zrxq8pjw7qjlm68mtp7e3yvxee4y5xrgjhhyf2fxhlphpckrvevh50u0qv5shx5d3d3y9849m62knuypy4sq80n8e7w074s20g3rmgttfnjj7qsz85qwcaffqp9t4u7gze987e6sfqz9v8pv9x5dfce0fulvej2jr6nsqvmtx0leqpkv8507ptckzxgucpeulajeahj27pgw2aj3q6d4swp9wu3jh2gvg6lwhjw9vq4z0ldlut9eqk5wqfpdh3awg3ff3jqlwjj9eudm2e20vkwgz0hdx2u2x72u8jtfg64g6qqs87m38wz5nw8wtqneepevtwzasv` / BTCPay Server / LNbits to on-chain BTC via submarine swap (e.g., Boltz, Phoenix, or Breez — no ID/KYC required).
2. **Swap Permissionless USDC to Native BTC (DEX / Atomic Swap):**
   - If holding any self-custodial USDC (`0.00 USDC`) at ``, swap via permissionless DEX / cross-chain atomic swap (THORSwap / Chainflip / Boltz) into native BTC.
3. **Consolidate to Cold Storage & Archive Proof Txids:**
   - Consolidate on-chain BTC from `bc1p2hkknjuqwuckwqv5qlm5k3zws5qy57fa3evued7nsvx2jxtfxuvqtldqew` into `cold_storage_address` (`bc1p2hkknjuqwuckwqv5qlm5k3zws5qy57fa3evued7nsvx2jxtfxuvqtldqew`).
   - Verify final UTXO confirmation (1+ blocks), record all sweep transaction IDs (`--tx <txid>`), and archive this `HANDOVER.md` alongside `ledger.json`.
