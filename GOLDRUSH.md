# GoldRush v2 — 100% People-Free Quant & Protocol Yield Engine

**Objective:** Accumulate **1.00000000 BTC** (`100,000,000 sats`) purely through **people-free, zero-selling** market & on-chain protocol mechanics—zero customers, zero marketing, zero KYC/IDs.

---

## Live People-Free Engines (`engines/`)

| Engine | Script | Live Feed | What It Does |
|---|---|---|---|
| **1. Delta-Neutral Perp Funding Arbitrage** | [`engines/funding-arb/scanner.py`](engines/funding-arb/scanner.py) | [`RESULTS.json`](engines/funding-arb/RESULTS.json) | Scans Hyperliquid (Zero-KYC DEX) + Bybit perpetual funding rates, computes annualized cash-and-carry APYs & breakeven days, and runs a persistent `$10,000` paper-trading portfolio (`paper_state.json`). |
| **2. Cross-Exchange Spot Spreads** | [`engines/spot-arb/scanner.py`](engines/spot-arb/scanner.py) | [`RESULTS.json`](engines/spot-arb/RESULTS.json) | Compares live spot prices across Hyperliquid, Kraken, and Coinbase for BTC, ETH, SOL, LINK, AVAX, and DOGE (gross & net spreads after `0.20%` taker fees). |
| **3. Zero-KYC On-Chain Yield** | [`engines/defi-yield/scanner.py`](engines/defi-yield/scanner.py) | [`RESULTS.json`](engines/defi-yield/RESULTS.json) | Filters DeFiLlama (`TVL >= $5M`, zero impermanent loss, organic base APY > 0) across BTC & major stablecoin pools. |
| **4. Prediction Market Mispricing** | [`engines/pred-arb/scanner.py`](engines/pred-arb/scanner.py) | [`RESULTS.json`](engines/pred-arb/RESULTS.json) | Scans Polymarket (USDC) & Manifold for `YES + NO < 1.00` Dutch-books and short-duration near-certainty bonding yields. |
| **5. Triangular Cycles & Stablecoin Pegs** | [`engines/triangular-arb/scanner.py`](engines/triangular-arb/scanner.py) | [`RESULTS.json`](engines/triangular-arb/RESULTS.json) | Evaluates 3-leg bid/ask orderbook cycles + stablecoin peg deviations (`bps`) across Kraken & Bybit Spot. |
| **Unified Runner** | [`engines/run_all.py`](engines/run_all.py) | [`data/activity.json`](data/activity.json) | Executes all 5 engines, logs live telemetry, and powers the 2-hour GitHub Action + 1-hour local daemon. |

---

## Command Center & Central Treasury

- **Live Quant Terminal:** [`index.html`](index.html) (`https://axionaut.github.io/GoldRush/`)
- **Self-Custodial Treasury:** [`treasury/treasury.py`](treasury/treasury.py) · [`treasury/vault.config.json`](treasury/vault.config.json) (Phoenix Taproot `bc1p...` + BOLT12 `lno1...`)
