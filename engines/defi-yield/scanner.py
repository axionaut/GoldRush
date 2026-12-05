#!/usr/bin/env python3
"""Zero-KYC On-Chain Protocol Yield Scanner.

Queries DeFiLlama Yields API and filters for battle-tested, zero-IL pools
with >= $5M TVL and organic base APY > 0 across BTC & major stablecoin assets.
"""

from __future__ import annotations

import datetime as dt
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"

MIN_TVL_USD = 5_000_000.0
BTC_TOKENS = {"BTC", "WBTC", "TBTC", "CBBTC", "LBTC", "FBTC"}
STABLE_TOKENS = {"USDC", "USDT", "DAI", "USDS", "PYUSD"}
ALLOWED_TOKENS = BTC_TOKENS | STABLE_TOKENS


def main() -> int:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    req = urllib.request.Request(
        "https://yields.llama.fi/pools",
        headers={"User-Agent": "GoldRush-Quant/2.0", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = json.loads(resp.read().decode("utf-8"))

    pools = raw.get("data", []) if isinstance(raw, dict) else []
    filtered: list[dict] = []
    for p in pools:
        try:
            tvl = float(p.get("tvlUsd") or 0.0)
            apy_base = float(p.get("apyBase") or 0.0)
            apy_total = float(p.get("apy") or apy_base)
        except (TypeError, ValueError):
            continue
        if tvl < MIN_TVL_USD or apy_base <= 0 or apy_base > 200:
            continue
        if str(p.get("ilRisk", "")).lower() != "no":
            continue
        symbol = str(p.get("symbol", "")).upper().strip()
        if symbol not in ALLOWED_TOKENS:
            continue

        filtered.append(
            {
                "project": str(p.get("project", "")),
                "chain": str(p.get("chain", "")),
                "symbol": symbol,
                "asset_class": "BTC" if symbol in BTC_TOKENS else "Stablecoin",
                "tvl_usd": round(tvl, 0),
                "apy_base_pct": round(apy_base, 2),
                "apy_total_pct": round(apy_total, 2),
                "pool_id": str(p.get("pool", "")),
            }
        )

    filtered.sort(key=lambda r: r["apy_base_pct"], reverse=True)
    top_15 = filtered[:15]

    payload = {
        "engine": "defi-yield",
        "updated_at": now_iso,
        "min_tvl_usd": MIN_TVL_USD,
        "total_matching_pools": len(filtered),
        "top_pools": top_15,
    }
    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    top_str = (
        f"{top_15[0]['project']} ({top_15[0]['chain']}) {top_15[0]['symbol']} @ {top_15[0]['apy_base_pct']}% base APY"
        if top_15
        else "None"
    )
    print(f"[defi-yield] matching={len(filtered)} | top={top_str}")
    return 0 if top_15 else 1


if __name__ == "__main__":
    raise SystemExit(main())
