#!/usr/bin/env python3
"""Prediction Market Mathematical Mispricing & Short-Duration Yield Scanner.

Queries Polymarket Gamma API (real USDC orderbook/CLOB prices; fast 4s timeout)
and Manifold Markets public API for:
  1) Dutch-Book / Sum-to-One Mispricing (YES + NO < $1.00)
  2) Near-Certainty Short-Duration Yield ("Bonding" Loophole: 92%-99.5% closing <= 60d)
"""

from __future__ import annotations

import datetime as dt
import json
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def fetch_json(url: str, timeout: int = 8) -> dict | list:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "GoldRush-Quant/2.0", "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def scan_polymarket(now: dt.datetime) -> tuple[list[dict], str]:
    url = (
        "https://gamma-api.polymarket.com/markets"
        "?active=true&closed=false&limit=100&order=volume24hr&ascending=false"
    )
    markets = fetch_json(url, timeout=4)
    if not isinstance(markets, list):
        return [], "Unexpected response"

    opps: list[dict] = []
    for m in markets:
        try:
            outcomes_raw = m.get("outcomePrices")
            prices = json.loads(outcomes_raw) if isinstance(outcomes_raw, str) else outcomes_raw
            if not isinstance(prices, list) or len(prices) != 2:
                continue
            p_yes = float(prices[0])
            p_no = float(prices[1])
            vol = float(m.get("volumeNum") or m.get("volume") or 0.0)
        except Exception:
            continue

        if p_yes <= 0 or p_no <= 0 or vol < 10_000:
            continue

        sum_p = p_yes + p_no
        question = str(m.get("question", "Market"))
        events = m.get("events")
        event_slug = (
            str(events[0].get("slug", "")).strip()
            if isinstance(events, list) and events and isinstance(events[0], dict)
            else ""
        )
        if event_slug:
            link = f"https://polymarket.com/event/{event_slug}"
            url_kind = "event"
        else:
            link = f"https://polymarket.com/markets?_q={urllib.parse.quote(question[:60])}"
            url_kind = "search"

        # 1. Dutch-book YES + NO < 1.00
        if sum_p < 0.995:
            edge_pct = ((1.0 - sum_p) / sum_p) * 100.0
            opps.append(
                {
                    "venue": "Polymarket (USDC)",
                    "type": "Dutch-Book (YES+NO<1)",
                    "question": question,
                    "prob_pct": round(sum_p * 100.0, 2),
                    "days_left": 0.0,
                    "apy_pct": round(edge_pct * 52.0, 1),
                    "edge_pct": round(edge_pct, 3),
                    "volume": round(vol, 0),
                    "url": link,
                    "url_kind": url_kind,
                }
            )
            continue

        # 2. Near-certainty bonding yield (92% - 99.5% closing within 60 days)
        best_p = max(p_yes, p_no)
        side = "YES" if p_yes >= p_no else "NO"
        end_iso = m.get("endDate")
        if 0.92 <= best_p <= 0.995 and end_iso:
            try:
                end_dt = dt.datetime.fromisoformat(str(end_iso).replace("Z", "+00:00"))
                days_left = (end_dt - now).total_seconds() / 86400.0
            except Exception:
                continue
            if 0.2 <= days_left <= 60.0:
                raw_return = (1.0 - best_p) / best_p
                apy_pct = raw_return * (365.0 / days_left) * 100.0
                opps.append(
                    {
                        "venue": "Polymarket (USDC)",
                        "type": f"Bonding ({side} @ {best_p:.3f})",
                        "question": question,
                        "prob_pct": round(best_p * 100.0, 2),
                        "days_left": round(days_left, 1),
                        "apy_pct": round(apy_pct, 2),
                        "edge_pct": round(raw_return * 100.0, 3),
                        "volume": round(vol, 0),
                        "url": link,
                        "url_kind": url_kind,
                    }
                )
    return opps, f"OK ({len(opps)} opps)"


def scan_manifold(now: dt.datetime) -> tuple[list[dict], str]:
    url = "https://api.manifold.markets/v0/search-markets?sort=liquidity&filter=open&contractType=BINARY&limit=100"
    markets = fetch_json(url, timeout=8)
    if not isinstance(markets, list):
        return [], "Unexpected response"

    opps: list[dict] = []
    now_ms = now.timestamp() * 1000.0
    for m in markets:
        if m.get("isResolved") or m.get("outcomeType") != "BINARY":
            continue
        try:
            p_yes = float(m.get("probability", 0.5))
            close_ms = float(m.get("closeTime") or 0.0)
            vol = float(m.get("volume") or 0.0)
            liq = float(m.get("totalLiquidity") or 0.0)
        except Exception:
            continue

        if close_ms <= now_ms or vol < 500 or liq < 100:
            continue
        days_left = (close_ms - now_ms) / 86_400_000.0
        if not (0.2 <= days_left <= 60.0):
            continue

        best_p = max(p_yes, 1.0 - p_yes)
        side = "YES" if p_yes >= 0.5 else "NO"
        if 0.90 <= best_p <= 0.995:
            raw_return = (1.0 - best_p) / best_p
            apy_pct = raw_return * (365.0 / days_left) * 100.0
            opps.append(
                {
                    "venue": "Manifold (Signal)",
                    "type": f"Bonding ({side} @ {best_p:.3f})",
                    "question": str(m.get("question", "Market")),
                    "prob_pct": round(best_p * 100.0, 2),
                    "days_left": round(days_left, 1),
                    "apy_pct": round(apy_pct, 2),
                    "edge_pct": round(raw_return * 100.0, 3),
                    "volume": round(vol, 0),
                    "url": str(m.get("url", "https://manifold.markets")),
                }
            )
    return opps, f"OK ({len(opps)} opps)"


def main() -> int:
    now = utc_now()
    venues_status: dict[str, str] = {}
    opps: list[dict] = []

    for name, fn in [("polymarket", scan_polymarket), ("manifold", scan_manifold)]:
        try:
            rows, status = fn(now)
            venues_status[name] = status
            opps.extend(rows)
        except Exception as exc:
            venues_status[name] = f"ERR: {exc}"

    opps.sort(key=lambda r: (1 if "Dutch-Book" in r["type"] else 0, r["apy_pct"]), reverse=True)
    top_12 = opps[:12]

    payload = {
        "engine": "pred-arb",
        "updated_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "venues_status": venues_status,
        "total_opportunities": len(opps),
        "top_opportunities": top_12,
    }
    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    top_str = (
        f"{top_12[0]['type']} {top_12[0]['apy_pct']}% APY ({top_12[0]['venue']})"
        if top_12
        else "None"
    )
    print(f"[pred-arb] opps={len(opps)} | top={top_str}")
    return 0 if (opps or any(v.startswith("OK") for v in venues_status.values())) else 1


if __name__ == "__main__":
    raise SystemExit(main())
