#!/usr/bin/env python3
"""Zero-KYC Delta-Neutral Perpetual Funding-Rate Arbitrage Scanner & Paper Trader.

Queries Hyperliquid (1h funding, Zero-KYC DEX) and Bybit (8h funding) public APIs,
computes annualized cash-and-carry APYs, maintains a $10,000 paper-trading portfolio,
and writes engines/funding-arb/RESULTS.json.
"""

from __future__ import annotations

import datetime as dt
import json
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"
PAPER_STATE_PATH = HERE / "paper_state.json"

ROUND_TRIP_FEE_PCT = 0.10  # 0.05% entry + 0.05% exit assumed
MIN_VOLUME_USD = 250_000.0
INITIAL_PAPER_USD = 10_000.0
MIN_PAPER_APY = 15.0
MAX_PAPER_POSITIONS = 3


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def fetch_json(url: str, payload: dict | None = None, timeout: int = 8) -> dict | list:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"User-Agent": "GoldRush-Quant/2.0", "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def scan_hyperliquid() -> tuple[list[dict], str]:
    raw = fetch_json(
        "https://api.hyperliquid.xyz/info",
        payload={"type": "metaAndAssetCtxs"},
        timeout=8,
    )
    if not isinstance(raw, list) or len(raw) < 2:
        return [], "Unexpected response shape"
    universe = raw[0].get("universe", [])
    ctxs = raw[1]
    rows: list[dict] = []
    for meta, ctx in zip(universe, ctxs):
        sym = str(meta.get("name", ""))
        if not sym or meta.get("isDelisted"):
            continue
        try:
            rate_1h = float(ctx.get("funding", 0.0))
            mark_px = float(ctx.get("markPx", 0.0))
            vol_24h = float(ctx.get("dayNtlVlm", 0.0))
        except (TypeError, ValueError):
            continue
        if mark_px <= 0 or vol_24h < MIN_VOLUME_USD or rate_1h <= 0:
            continue
        apy = rate_1h * 24.0 * 365.0 * 100.0
        daily_pct = rate_1h * 24.0 * 100.0
        breakeven_days = ROUND_TRIP_FEE_PCT / daily_pct if daily_pct > 0 else 9999.0
        rows.append(
            {
                "symbol": f"{sym}-PERP",
                "asset": sym,
                "venue": "Hyperliquid (Zero-KYC DEX)",
                "interval": "1h",
                "rate_pct": round(rate_1h * 100.0, 5),
                "apy_pct": round(apy, 2),
                "mark_price": round(mark_px, 4),
                "volume_24h_usd": round(vol_24h, 0),
                "breakeven_days": round(breakeven_days, 2),
                "strategy": "Long Spot + Short Perp",
            }
        )
    return rows, "OK"


def scan_bybit() -> tuple[list[dict], str]:
    raw = fetch_json("https://api.bybit.com/v5/market/tickers?category=linear", timeout=8)
    items = raw.get("result", {}).get("list", []) if isinstance(raw, dict) else []
    rows: list[dict] = []
    for item in items:
        sym = str(item.get("symbol", ""))
        if not sym.endswith("USDT"):
            continue
        try:
            rate_8h = float(item.get("fundingRate", 0.0))
            mark_px = float(item.get("markPrice", 0.0))
            vol_24h = float(item.get("turnover24h", 0.0))
        except (TypeError, ValueError):
            continue
        if mark_px <= 0 or vol_24h < MIN_VOLUME_USD or rate_8h <= 0:
            continue
        apy = rate_8h * 3.0 * 365.0 * 100.0
        daily_pct = rate_8h * 3.0 * 100.0
        breakeven_days = ROUND_TRIP_FEE_PCT / daily_pct if daily_pct > 0 else 9999.0
        rows.append(
            {
                "symbol": sym,
                "asset": sym.replace("USDT", ""),
                "venue": "Bybit Linear",
                "interval": "8h",
                "rate_pct": round(rate_8h * 100.0, 5),
                "apy_pct": round(apy, 2),
                "mark_price": round(mark_px, 4),
                "volume_24h_usd": round(vol_24h, 0),
                "breakeven_days": round(breakeven_days, 2),
                "strategy": "Long Spot + Short Perp",
            }
        )
    return rows, "OK"


def update_paper_portfolio(ranked: list[dict], now: dt.datetime) -> dict:
    """Maintain persistent delta-neutral paper portfolio accruing simulated funding yield."""
    now_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    if PAPER_STATE_PATH.exists():
        state = json.loads(PAPER_STATE_PATH.read_text(encoding="utf-8"))
    else:
        state = {
            "started_at": now_iso,
            "last_updated": now_iso,
            "initial_capital_usd": INITIAL_PAPER_USD,
            "equity_usd": INITIAL_PAPER_USD,
            "realized_funding_usd": 0.0,
            "positions": [],
            "history": [],
        }

    # Accrue simulated funding for elapsed time since last update
    try:
        last_dt = dt.datetime.fromisoformat(state["last_updated"].replace("Z", "+00:00"))
        elapsed_hours = max(0.0, min(24.0, (now - last_dt).total_seconds() / 3600.0))
    except Exception:
        elapsed_hours = 0.0

    # Index current live APYs by (venue, symbol)
    live_map = {(r["venue"], r["symbol"]): r for r in ranked}
    accrued_this_tick = 0.0
    for pos in state.get("positions", []):
        live_row = live_map.get((pos["venue"], pos["symbol"]))
        apy_pct = live_row["apy_pct"] if live_row else pos.get("apy_pct", 0.0)
        pos["apy_pct"] = apy_pct
        if elapsed_hours > 0 and apy_pct > 0:
            yield_usd = pos["notional_usd"] * (apy_pct / 100.0) * (elapsed_hours / (365.0 * 24.0))
            pos["accrued_usd"] = round(pos.get("accrued_usd", 0.0) + yield_usd, 4)
            accrued_this_tick += yield_usd

    state["realized_funding_usd"] = round(state.get("realized_funding_usd", 0.0) + accrued_this_tick, 4)
    state["equity_usd"] = round(state["initial_capital_usd"] + state["realized_funding_usd"], 4)

    # Rebalance into top 3 highest-APY delta-neutral opportunities >= MIN_PAPER_APY
    # Keep distinct assets so we don't double-count the same token
    eligible: list[dict] = []
    seen_assets: set[str] = set()
    for r in ranked:
        if r["apy_pct"] < MIN_PAPER_APY:
            continue
        if r["asset"] in seen_assets:
            continue
        seen_assets.add(r["asset"])
        eligible.append(r)
        if len(eligible) >= MAX_PAPER_POSITIONS:
            break

    if eligible:
        per_slot = round(state["equity_usd"] / len(eligible), 2)
        prev_accrued = {(p["venue"], p["symbol"]): p.get("accrued_usd", 0.0) for p in state.get("positions", [])}
        state["positions"] = [
            {
                "symbol": r["symbol"],
                "asset": r["asset"],
                "venue": r["venue"],
                "notional_usd": per_slot,
                "apy_pct": r["apy_pct"],
                "accrued_usd": prev_accrued.get((r["venue"], r["symbol"]), 0.0),
                "opened_at": now_iso,
            }
            for r in eligible
        ]

    state["last_updated"] = now_iso
    if accrued_this_tick > 0 or not state.get("history"):
        state.setdefault("history", []).append(
            {
                "timestamp": now_iso,
                "equity_usd": state["equity_usd"],
                "accrued_tick_usd": round(accrued_this_tick, 4),
            }
        )
        state["history"] = state["history"][-50:]

    PAPER_STATE_PATH.write_text(json.dumps(state, indent=2) + "\n", encoding="utf-8")
    return state


def main() -> int:
    now = utc_now()
    venues_status: dict[str, str] = {}
    all_rows: list[dict] = []

    for venue_name, fn in [("hyperliquid", scan_hyperliquid), ("bybit", scan_bybit)]:
        try:
            rows, status = fn()
            venues_status[venue_name] = f"{status} ({len(rows)} pairs)"
            all_rows.extend(rows)
        except Exception as exc:
            venues_status[venue_name] = f"ERR: {exc}"

    all_rows.sort(key=lambda r: r["apy_pct"], reverse=True)
    top_15 = all_rows[:15]
    paper = update_paper_portfolio(all_rows, now)

    payload = {
        "engine": "funding-arb",
        "updated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "venues_status": venues_status,
        "total_opportunities": len(all_rows),
        "top_opportunities": top_15,
        "paper_portfolio": {
            "initial_capital_usd": paper["initial_capital_usd"],
            "equity_usd": paper["equity_usd"],
            "realized_funding_usd": paper["realized_funding_usd"],
            "roi_pct": round((paper["realized_funding_usd"] / paper["initial_capital_usd"]) * 100.0, 4),
            "positions": paper["positions"],
        },
    }
    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    top_str = f"{top_15[0]['symbol']} @ {top_15[0]['apy_pct']}% APY ({top_15[0]['venue']})" if top_15 else "None"
    print(
        f"[funding-arb] opportunities={len(all_rows)} | top={top_str} | "
        f"paper_equity=${paper['equity_usd']:.4f} (+${paper['realized_funding_usd']:.4f})"
    )
    return 0 if all_rows else 1


if __name__ == "__main__":
    raise SystemExit(main())
