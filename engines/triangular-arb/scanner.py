#!/usr/bin/env python3
"""Triangular Orderbook Cycle & Stablecoin De-Peg Scanner.

Uses real live bid/ask orderbook top-of-book prices from Kraken and Bybit Spot
(never mid-price illusions) to scan 3-leg triangular cycles and stablecoin peg deviations.
"""

from __future__ import annotations

import datetime as dt
import json
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"

KRAKEN_PAIRS = "XBTUSD,ETHUSD,ETHXBT,SOLUSD,SOLETH,SOLXBT,USDTUSD,USDCUSD,DAIUSD"
TAKER_CYCLE_FEE_PCT = 0.30  # 3 legs x 0.10% benchmark taker fee


def fetch_json(url: str, timeout: int = 8) -> dict:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "GoldRush-Quant/2.0", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_kraken_book() -> dict[str, dict[str, float]]:
    raw = fetch_json(f"https://api.kraken.com/0/public/Ticker?pair={KRAKEN_PAIRS}", timeout=8)
    result = raw.get("result", {}) if isinstance(raw, dict) else {}
    out: dict[str, dict[str, float]] = {}
    for pair_key, ticker in result.items():
        try:
            ask = float(ticker["a"][0])
            bid = float(ticker["b"][0])
            last = float(ticker["c"][0])
            if ask > 0 and bid > 0:
                out[pair_key] = {"ask": ask, "bid": bid, "last": last}
        except Exception:
            continue
    return out


def fetch_bybit_spot_book() -> dict[str, dict[str, float]]:
    raw = fetch_json("https://api.bybit.com/v5/market/tickers?category=spot", timeout=8)
    items = raw.get("result", {}).get("list", []) if isinstance(raw, dict) else []
    wanted = {"BTCUSDT", "ETHUSDT", "ETHBTC", "SOLUSDT", "SOLBTC", "SOLETH", "USDCUSDT"}
    out: dict[str, dict[str, float]] = {}
    for item in items:
        sym = str(item.get("symbol", ""))
        if sym not in wanted:
            continue
        try:
            ask = float(item.get("ask1Price") or 0.0)
            bid = float(item.get("bid1Price") or 0.0)
            last = float(item.get("lastPrice") or 0.0)
            if ask > 0 and bid > 0:
                out[sym] = {"ask": ask, "bid": bid, "last": last}
        except Exception:
            continue
    return out


def eval_cycle(venue: str, name: str, rate_factor: float) -> dict:
    gross_pct = (rate_factor - 1.0) * 100.0
    net_taker_pct = gross_pct - TAKER_CYCLE_FEE_PCT
    return {
        "venue": venue,
        "cycle": name,
        "gross_pct": round(gross_pct, 4),
        "net_maker_pct": round(gross_pct, 4),
        "net_taker_pct": round(net_taker_pct, 4),
        "actionable_taker": net_taker_pct > 0.0,
        "actionable_maker": gross_pct > 0.0,
    }


def compute_kraken_cycles(k: dict[str, dict[str, float]]) -> list[dict]:
    cycles: list[dict] = []
    # Kraken pair keys: XXBTZUSD, XETHZUSD, XETHXXBT, SOLUSD, SOLETH, SOLXBT
    if all(p in k for p in ("XXBTZUSD", "XETHZUSD", "XETHXXBT")):
        # Forward: USD -> BTC (buy XBTUSD @ ask) -> ETH (buy ETHXBT @ ask) -> USD (sell ETHUSD @ bid)
        f1 = (1.0 / k["XXBTZUSD"]["ask"]) * (1.0 / k["XETHXXBT"]["ask"]) * k["XETHZUSD"]["bid"]
        cycles.append(eval_cycle("Kraken", "USD -> BTC -> ETH -> USD", f1))
        # Reverse: USD -> ETH (buy ETHUSD @ ask) -> BTC (sell ETHXBT @ bid) -> USD (sell XBTUSD @ bid)
        r1 = (1.0 / k["XETHZUSD"]["ask"]) * k["XETHXXBT"]["bid"] * k["XXBTZUSD"]["bid"]
        cycles.append(eval_cycle("Kraken", "USD -> ETH -> BTC -> USD", r1))

    if all(p in k for p in ("XETHZUSD", "SOLUSD", "SOLETH")):
        # Forward: USD -> ETH (buy ETHUSD @ ask) -> SOL (buy SOLETH @ ask) -> USD (sell SOLUSD @ bid)
        f2 = (1.0 / k["XETHZUSD"]["ask"]) * (1.0 / k["SOLETH"]["ask"]) * k["SOLUSD"]["bid"]
        cycles.append(eval_cycle("Kraken", "USD -> ETH -> SOL -> USD", f2))
        # Reverse: USD -> SOL (buy SOLUSD @ ask) -> ETH (sell SOLETH @ bid) -> USD (sell ETHUSD @ bid)
        r2 = (1.0 / k["SOLUSD"]["ask"]) * k["SOLETH"]["bid"] * k["ETHUSD" if "ETHUSD" in k else "XETHZUSD"]["bid"]
        cycles.append(eval_cycle("Kraken", "USD -> SOL -> ETH -> USD", r2))

    if all(p in k for p in ("XXBTZUSD", "SOLUSD", "SOLXBT")):
        f3 = (1.0 / k["XXBTZUSD"]["ask"]) * (1.0 / k["SOLXBT"]["ask"]) * k["SOLUSD"]["bid"]
        cycles.append(eval_cycle("Kraken", "USD -> BTC -> SOL -> USD", f3))
        r3 = (1.0 / k["SOLUSD"]["ask"]) * k["SOLXBT"]["bid"] * k["XXBTZUSD"]["bid"]
        cycles.append(eval_cycle("Kraken", "USD -> SOL -> BTC -> USD", r3))

    return cycles


def compute_bybit_cycles(b: dict[str, dict[str, float]]) -> list[dict]:
    cycles: list[dict] = []
    if all(p in b for p in ("BTCUSDT", "ETHUSDT", "ETHBTC")):
        f1 = (1.0 / b["BTCUSDT"]["ask"]) * (1.0 / b["ETHBTC"]["ask"]) * b["ETHUSDT"]["bid"]
        cycles.append(eval_cycle("Bybit Spot", "USDT -> BTC -> ETH -> USDT", f1))
        r1 = (1.0 / b["ETHUSDT"]["ask"]) * b["ETHBTC"]["bid"] * b["BTCUSDT"]["bid"]
        cycles.append(eval_cycle("Bybit Spot", "USDT -> ETH -> BTC -> USDT", r1))

    if all(p in b for p in ("BTCUSDT", "SOLUSDT", "SOLBTC")):
        f2 = (1.0 / b["BTCUSDT"]["ask"]) * (1.0 / b["SOLBTC"]["ask"]) * b["SOLUSDT"]["bid"]
        cycles.append(eval_cycle("Bybit Spot", "USDT -> BTC -> SOL -> USDT", f2))
        r2 = (1.0 / b["SOLUSDT"]["ask"]) * b["SOLBTC"]["bid"] * b["BTCUSDT"]["bid"]
        cycles.append(eval_cycle("Bybit Spot", "USDT -> SOL -> BTC -> USDT", r2))

    return cycles


def compute_stablecoin_pegs(k: dict[str, dict[str, float]], b: dict[str, dict[str, float]]) -> list[dict]:
    pegs: list[dict] = []
    checks = [
        ("Kraken", "USDT/USD", k.get("USDTZUSD")),
        ("Kraken", "USDC/USD", k.get("USDCUSD")),
        ("Kraken", "DAI/USD", k.get("DAIUSD")),
        ("Bybit Spot", "USDC/USDT", b.get("USDCUSDT")),
    ]
    for venue, label, quote in checks:
        if not quote:
            continue
        mid = (quote["bid"] + quote["ask"]) / 2.0
        bps_off = (mid - 1.0) * 10000.0
        pegs.append(
            {
                "venue": venue,
                "pair": label,
                "bid": round(quote["bid"], 5),
                "ask": round(quote["ask"], 5),
                "mid": round(mid, 5),
                "deviation_bps": round(bps_off, 2),
            }
        )
    pegs.sort(key=lambda r: abs(r["deviation_bps"]), reverse=True)
    return pegs


def main() -> int:
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    venues_status: dict[str, str] = {}
    kraken_book: dict[str, dict[str, float]] = {}
    bybit_book: dict[str, dict[str, float]] = {}

    try:
        kraken_book = fetch_kraken_book()
        venues_status["kraken"] = f"OK ({len(kraken_book)} pairs)"
    except Exception as exc:
        venues_status["kraken"] = f"ERR: {exc}"

    try:
        bybit_book = fetch_bybit_spot_book()
        venues_status["bybit_spot"] = f"OK ({len(bybit_book)} pairs)"
    except Exception as exc:
        venues_status["bybit_spot"] = f"ERR: {exc}"

    cycles = compute_kraken_cycles(kraken_book) + compute_bybit_cycles(bybit_book)
    cycles.sort(key=lambda r: r["gross_pct"], reverse=True)
    pegs = compute_stablecoin_pegs(kraken_book, bybit_book)

    payload = {
        "engine": "triangular-arb",
        "updated_at": now_iso,
        "taker_fee_pct": TAKER_CYCLE_FEE_PCT,
        "venues_status": venues_status,
        "cycles": cycles,
        "stablecoin_pegs": pegs,
    }
    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    top_str = (
        f"{cycles[0]['cycle']} ({cycles[0]['venue']}) gross={cycles[0]['gross_pct']:+.4f}%"
        if cycles
        else "None"
    )
    print(f"[triangular-arb] cycles={len(cycles)} pegs={len(pegs)} | top={top_str}")
    return 0 if (cycles or pegs) else 1


if __name__ == "__main__":
    raise SystemExit(main())
