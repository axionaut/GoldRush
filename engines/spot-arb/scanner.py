#!/usr/bin/env python3
"""Cross-Exchange Spot Spread Scanner.

Fetches live spot prices across Hyperliquid (Zero-KYC DEX), Kraken, and Coinbase
for major liquid assets and computes gross & net spreads after 0.20% taker fees.
"""

from __future__ import annotations

import datetime as dt
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"

ASSETS = ["BTC", "ETH", "SOL", "LINK", "AVAX", "DOGE"]
KRAKEN_MAP = {
    "BTC": "XXBTZUSD",
    "ETH": "XETHZUSD",
    "SOL": "SOLUSD",
    "LINK": "LINKUSD",
    "AVAX": "AVAXUSD",
    "DOGE": "XDGUSD",
}
TAKER_FEE_ROUNDTRIP_PCT = 0.20


def fetch_json(url: str, payload: dict | None = None, timeout: int = 8) -> dict | list:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"User-Agent": "GoldRush-Quant/2.0", "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_hyperliquid_mids() -> dict[str, float]:
    raw = fetch_json("https://api.hyperliquid.xyz/info", payload={"type": "allMids"}, timeout=8)
    out: dict[str, float] = {}
    if isinstance(raw, dict):
        for asset in ASSETS:
            if asset in raw:
                try:
                    out[asset] = float(raw[asset])
                except (TypeError, ValueError):
                    pass
    return out


def fetch_kraken_prices() -> dict[str, float]:
    pairs = "XBTUSD,ETHUSD,SOLUSD,LINKUSD,AVAXUSD,DOGEUSD"
    raw = fetch_json(f"https://api.kraken.com/0/public/Ticker?pair={pairs}", timeout=8)
    result = raw.get("result", {}) if isinstance(raw, dict) else {}
    out: dict[str, float] = {}
    for asset, kkey in KRAKEN_MAP.items():
        ticker = result.get(kkey)
        if ticker and isinstance(ticker.get("c"), list):
            try:
                out[asset] = float(ticker["c"][0])
            except (TypeError, ValueError):
                pass
    return out


def fetch_coinbase_prices() -> dict[str, float]:
    out: dict[str, float] = {}
    for asset in ASSETS:
        try:
            raw = fetch_json(f"https://api.coinbase.com/v2/prices/{asset}-USD/spot", timeout=6)
            amt = raw.get("data", {}).get("amount")
            if amt:
                out[asset] = float(amt)
        except Exception:
            continue
    return out


def main() -> int:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    venues_status: dict[str, str] = {}
    venue_prices: dict[str, dict[str, float]] = {}

    for label, fn in [
        ("Hyperliquid", fetch_hyperliquid_mids),
        ("Kraken", fetch_kraken_prices),
        ("Coinbase", fetch_coinbase_prices),
    ]:
        try:
            prices = fn()
            venue_prices[label] = prices
            venues_status[label] = f"OK ({len(prices)} assets)"
        except Exception as exc:
            venue_prices[label] = {}
            venues_status[label] = f"ERR: {exc}"

    spreads: list[dict] = []
    for asset in ASSETS:
        quotes: list[tuple[str, float]] = []
        for venue, pmap in venue_prices.items():
            if asset in pmap and pmap[asset] > 0:
                quotes.append((venue, pmap[asset]))
        if len(quotes) < 2:
            continue
        quotes.sort(key=lambda x: x[1])
        buy_venue, buy_px = quotes[0]
        sell_venue, sell_px = quotes[-1]
        gross_pct = ((sell_px - buy_px) / buy_px) * 100.0
        net_pct = gross_pct - TAKER_FEE_ROUNDTRIP_PCT
        spreads.append(
            {
                "asset": asset,
                "buy_venue": buy_venue,
                "buy_price": round(buy_px, 4),
                "sell_venue": sell_venue,
                "sell_price": round(sell_px, 4),
                "gross_spread_pct": round(gross_pct, 4),
                "net_spread_pct": round(net_pct, 4),
                "actionable": net_pct > 0.0,
                "quotes": {v: round(p, 4) for v, p in quotes},
            }
        )

    spreads.sort(key=lambda r: r["net_spread_pct"], reverse=True)
    payload = {
        "engine": "spot-arb",
        "updated_at": now_iso,
        "fee_assumption_pct": TAKER_FEE_ROUNDTRIP_PCT,
        "venues_status": venues_status,
        "spreads": spreads,
    }
    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    top_str = (
        f"{spreads[0]['asset']} {spreads[0]['buy_venue']}->{spreads[0]['sell_venue']} "
        f"(gross={spreads[0]['gross_spread_pct']:.3f}%, net={spreads[0]['net_spread_pct']:.3f}%)"
        if spreads
        else "None"
    )
    print(f"[spot-arb] pairs={len(spreads)} | top={top_str}")
    return 0 if spreads else 1


if __name__ == "__main__":
    raise SystemExit(main())
