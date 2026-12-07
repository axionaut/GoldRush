#!/usr/bin/env python3
"""GoldRush Treasury CLI — Ledger, live BTC valuation, STATUS.json, and HANDOVER.md.

Uses Python 3 standard library only.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

TREASURY_DIR = Path(__file__).resolve().parent
VAULT_CONFIG_PATH = TREASURY_DIR / "vault.config.json"
LEDGER_PATH = TREASURY_DIR / "ledger.json"
STATUS_PATH = TREASURY_DIR / "STATUS.json"
HANDOVER_PATH = TREASURY_DIR / "HANDOVER.md"
TRANSACTIONS_PATH = TREASURY_DIR / "transactions.json"

COINBASE_SPOT_URL = "https://api.coinbase.com/v2/prices/BTC-USD/spot"
COINBASE_FX_URL = "https://api.coinbase.com/v2/exchange-rates?currency=USD"
BASE_RPC_URL = "https://mainnet.base.org"
BASE_RPC_URLS = ("https://base-rpc.publicnode.com", "https://mainnet.base.org")
BASE_USDC_CONTRACT = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"
ERC20_TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef"
FALLBACK_BTC_USD = 100000.0
FALLBACK_USD_INR = 84.0
HTTP_TIMEOUT_SECONDS = 8
SATS_PER_BTC = 100_000_000

DEFAULT_RAIL_BY_CURRENCY = {
    "BTC": "btc",
    "SATS": "lightning",
    "USD": "direct",
    "INR": "inr",
    "USDC": "usdc",
}

PLACEHOLDER_MARKERS = (
    "REPLACE_WITH",
    "REPLACE_",
    "you@phoenixwallet.me",
    "you@getalby.com",
    "example.com",
)


def utc_now_iso() -> str:
    """Return current UTC timestamp in ISO-8601 format with Z suffix."""
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_json(path: Path, default: dict[str, Any] | None = None) -> dict[str, Any]:
    """Load JSON object from disk, returning default if missing."""
    if not path.exists():
        if default is not None:
            return default
        raise FileNotFoundError(f"Required file not found: {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def save_json(path: Path, payload: dict[str, Any]) -> None:
    """Write formatted JSON to disk atomically enough for CLI use."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as fh:
        json.dump(payload, fh, indent=2)
        fh.write("\n")


def load_ledger() -> dict[str, Any]:
    """Load treasury ledger, initializing structure if missing."""
    default_ledger = {
        "target_btc": 1.0,
        "target_sats": SATS_PER_BTC,
        "updated_at": utc_now_iso(),
        "totals": {"btc": 0.0, "sats": 0, "usd": 0.0, "inr": 0.0, "usdc": 0.0},
        "entries": [],
    }
    ledger = load_json(LEDGER_PATH, default=default_ledger)
    ledger.setdefault("target_btc", 1.0)
    ledger.setdefault("target_sats", SATS_PER_BTC)
    ledger.setdefault("totals", {"btc": 0.0, "sats": 0, "usd": 0.0, "inr": 0.0, "usdc": 0.0})
    ledger["totals"].setdefault("inr", 0.0)
    ledger.setdefault("entries", [])
    return ledger


def fetch_btc_price() -> tuple[float, str]:
    """Fetch live BTC/USD spot price from Coinbase, falling back on error."""
    req = urllib.request.Request(
        COINBASE_SPOT_URL,
        headers={
            "Accept": "application/json",
            "User-Agent": "GoldRush-Treasury/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            raw = resp.read().decode("utf-8")
            payload = json.loads(raw)
            price = float(payload["data"]["amount"])
            if price > 0:
                return price, "coinbase"
    except (
        urllib.error.URLError,
        urllib.error.HTTPError,
        TimeoutError,
        OSError,
        KeyError,
        ValueError,
        TypeError,
    ):
        pass
    return FALLBACK_BTC_USD, "fallback"


def fetch_usd_inr_rate() -> tuple[float, str]:
    """Fetch live USD/INR exchange rate from Coinbase, falling back on error."""
    req = urllib.request.Request(
        COINBASE_FX_URL,
        headers={
            "Accept": "application/json",
            "User-Agent": "GoldRush-Treasury/1.0",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            rate = float(payload["data"]["rates"]["INR"])
            if rate > 0:
                return rate, "coinbase"
    except (
        urllib.error.URLError,
        urllib.error.HTTPError,
        TimeoutError,
        OSError,
        KeyError,
        ValueError,
        TypeError,
    ):
        pass
    return FALLBACK_USD_INR, "fallback"


def _base_rpc_call(method: str, params: list[Any]) -> Any | None:
    """Execute a JSON-RPC call against public Base endpoints with fallback."""
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": method,
            "params": params,
        }
    ).encode("utf-8")
    for rpc_url in BASE_RPC_URLS:
        req = urllib.request.Request(
            rpc_url,
            data=body,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "GoldRush-Treasury/1.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_SECONDS) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
                if isinstance(payload, dict) and not payload.get("error") and "result" in payload:
                    return payload.get("result")
        except (
            urllib.error.URLError,
            urllib.error.HTTPError,
            TimeoutError,
            OSError,
            KeyError,
            ValueError,
            TypeError,
        ):
            continue
    return None


def fetch_base_usdc_balance(address: str) -> tuple[float, str]:
    """Fetch live Base ERC-20 USDC balance for the configured receive address."""
    addr = str(address or "").strip()
    if not re.fullmatch(r"0x[a-fA-F0-9]{40}", addr):
        return 0.0, "unconfigured"

    calldata = "0x70a08231" + addr[2:].lower().rjust(64, "0")
    raw_hex = str(_base_rpc_call("eth_call", [{"to": BASE_USDC_CONTRACT, "data": calldata}, "latest"]) or "")
    if raw_hex.startswith("0x"):
        try:
            raw_units = int(raw_hex, 16)
            return round(raw_units / 1_000_000.0, 6), "base_rpc"
        except ValueError:
            pass
    return 0.0, "unavailable"


def sync_base_usdc_transactions(usdc_address: str) -> dict[str, Any]:
    """Incrementally scan Base USDC Transfer events into treasury/transactions.json."""
    addr = str(usdc_address or "").strip()
    store = load_json(
        TRANSACTIONS_PATH,
        default={
            "schema_version": 1,
            "network": "eip155:8453",
            "token": "USDC",
            "token_contract": BASE_USDC_CONTRACT,
            "vault_address": addr,
            "explorer_address_url": f"https://basescan.org/address/{addr}#tokentxns" if addr else "",
            "last_scanned_block": 0,
            "updated_at": utc_now_iso(),
            "known_payers": {},
            "transactions": [],
        },
    )
    if not re.fullmatch(r"0x[a-fA-F0-9]{40}", addr):
        return store

    txs: list[dict[str, Any]] = list(store.get("transactions") or [])
    seen_hashes = {str(item.get("tx_hash") or "").lower() for item in txs if item.get("tx_hash")}
    known_payers = {str(k).lower(): v for k, v in (store.get("known_payers") or {}).items()}

    head_hex = _base_rpc_call("eth_blockNumber", [])
    if not isinstance(head_hex, str) or not head_hex.startswith("0x"):
        return store
    try:
        head_block = int(head_hex, 16)
    except ValueError:
        return store

    last_scanned = int(store.get("last_scanned_block") or 0)
    if last_scanned <= 0:
        last_scanned = max((int(item.get("block_number") or 0) for item in txs), default=max(0, head_block - 9_000))

    if head_block <= last_scanned:
        return store

    padded_to = "0x" + addr[2:].lower().rjust(64, "0")
    vault_lower = addr.lower()
    chunk_size = 9_000
    max_chunks = 40
    block_ts_cache: dict[int, str] = {}
    scanned_to = last_scanned
    new_count = 0
    cursor = last_scanned + 1

    for _ in range(max_chunks):
        if cursor > head_block:
            break
        chunk_end = min(head_block, cursor + chunk_size - 1)
        logs = _base_rpc_call(
            "eth_getLogs",
            [
                {
                    "address": BASE_USDC_CONTRACT,
                    "fromBlock": hex(cursor),
                    "toBlock": hex(chunk_end),
                    "topics": [ERC20_TRANSFER_TOPIC, None, padded_to],
                }
            ],
        )
        if not isinstance(logs, list):
            break

        for log in logs:
            tx_hash = str(log.get("transactionHash") or "").lower()
            if not tx_hash or tx_hash in seen_hashes:
                continue
            topics = log.get("topics") or []
            if len(topics) < 3:
                continue
            from_addr = "0x" + str(topics[1])[-40:].lower()
            if from_addr == vault_lower:
                continue
            try:
                raw_val = int(str(log.get("data") or "0x0"), 16)
                blk_num = int(str(log.get("blockNumber") or "0x0"), 16)
            except ValueError:
                continue
            amount_usdc = round(raw_val / 1_000_000.0, 6)
            if amount_usdc <= 0:
                continue

            ts_iso = block_ts_cache.get(blk_num)
            if not ts_iso:
                blk = _base_rpc_call("eth_getBlockByNumber", [hex(blk_num), False])
                if isinstance(blk, dict) and blk.get("timestamp"):
                    ts_sec = int(str(blk["timestamp"]), 16)
                    ts_iso = dt.datetime.fromtimestamp(ts_sec, tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                else:
                    ts_iso = utc_now_iso()
                block_ts_cache[blk_num] = ts_iso

            payer_meta = known_payers.get(from_addr) or {}
            category = str(payer_meta.get("category") or "external_buyer")
            source_label = str(payer_meta.get("source_label") or "External x402 Buyer")
            facilitator = str(payer_meta.get("facilitator") or "Base USDC Transfer")

            txs.append(
                {
                    "tx_hash": tx_hash,
                    "timestamp_utc": ts_iso,
                    "block_number": blk_num,
                    "amount_usdc": amount_usdc,
                    "route": "Base USDC x402",
                    "payer": from_addr,
                    "category": category,
                    "source_label": source_label,
                    "facilitator": facilitator,
                    "network": "eip155:8453",
                    "explorer_url": f"https://basescan.org/tx/{tx_hash}",
                    "note": "Detected automatically via Base RPC USDC Transfer log",
                }
            )
            seen_hashes.add(tx_hash)
            new_count += 1

        scanned_to = chunk_end
        cursor = chunk_end + 1

    if scanned_to > last_scanned or new_count > 0:
        txs.sort(key=lambda x: (str(x.get("timestamp_utc") or ""), int(x.get("block_number") or 0)), reverse=True)
        store["vault_address"] = addr
        store["explorer_address_url"] = f"https://basescan.org/address/{addr}#tokentxns"
        store["last_scanned_block"] = scanned_to
        store["updated_at"] = utc_now_iso()
        store["transactions"] = txs
        save_json(TRANSACTIONS_PATH, store)

    return store


def entry_to_btc(amount: float, currency: str, btc_price: float, usd_inr: float = FALLBACK_USD_INR) -> float:
    """Convert an entry amount in BTC/SATS/USD/INR/USDC to BTC equivalent."""
    cur = currency.upper()
    if cur == "BTC":
        return amount
    if cur == "SATS":
        return amount / SATS_PER_BTC
    if cur in ("USD", "USDC"):
        return amount / btc_price if btc_price > 0 else 0.0
    if cur == "INR":
        usd_amt = amount / usd_inr if usd_inr > 0 else 0.0
        return usd_amt / btc_price if btc_price > 0 else 0.0
    raise ValueError(f"Unsupported currency: {currency}")


def recalculate_totals(entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Recalculate canonical totals dictionary from ledger entries."""
    btc_total = 0.0
    sats_total = 0
    usd_total = 0.0
    inr_total = 0.0
    usdc_total = 0.0

    for entry in entries:
        cur = str(entry.get("currency", "")).upper()
        amt = float(entry.get("amount", 0.0))
        if cur == "BTC":
            btc_total += amt
        elif cur == "SATS":
            sats_total += int(round(amt))
        elif cur == "USD":
            usd_total += amt
        elif cur == "INR":
            inr_total += amt
        elif cur == "USDC":
            usdc_total += amt

    return {
        "btc": round(btc_total, 8),
        "sats": sats_total,
        "usd": round(usd_total, 2),
        "inr": round(inr_total, 2),
        "usdc": round(usdc_total, 2),
    }


def _empty_bucket() -> dict[str, Any]:
    return {
        "btc": 0.0,
        "sats": 0,
        "usd": 0.0,
        "inr": 0.0,
        "usdc": 0.0,
        "btc_equivalent": 0.0,
        "usd_equivalent": 0.0,
        "inr_equivalent": 0.0,
        "entries": 0,
    }


def _add_to_bucket(
    bucket: dict[str, Any], amount: float, currency: str, btc_price: float, usd_inr: float
) -> None:
    cur = currency.upper()
    if cur == "BTC":
        bucket["btc"] = round(bucket["btc"] + amount, 8)
    elif cur == "SATS":
        bucket["sats"] += int(round(amount))
    elif cur == "USD":
        bucket["usd"] = round(bucket["usd"] + amount, 2)
    elif cur == "INR":
        bucket["inr"] = round(bucket["inr"] + amount, 2)
    elif cur == "USDC":
        bucket["usdc"] = round(bucket["usdc"] + amount, 2)

    btc_eq = entry_to_btc(amount, cur, btc_price, usd_inr)
    bucket["btc_equivalent"] = round(bucket["btc_equivalent"] + btc_eq, 8)
    bucket["usd_equivalent"] = round(bucket["btc_equivalent"] * btc_price, 2)
    bucket["inr_equivalent"] = round(bucket["usd_equivalent"] * usd_inr, 2)
    bucket["entries"] += 1


def compute_metrics(
    ledger: dict[str, Any],
    btc_price: float,
    price_source: str,
    usd_inr: float = FALLBACK_USD_INR,
    fx_source: str = "fallback",
    usdc_address: str = "",
    onchain_usdc: float = 0.0,
    usdc_source: str = "unconfigured",
    tx_store: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compute unified balances across BTC, SATS, USD, INR, and USDC."""
    entries: list[dict[str, Any]] = ledger.get("entries", [])
    totals = (
        recalculate_totals(entries)
        if entries
        else {
            "btc": round(float(ledger.get("totals", {}).get("btc", 0.0)), 8),
            "sats": int(ledger.get("totals", {}).get("sats", 0)),
            "usd": round(float(ledger.get("totals", {}).get("usd", 0.0)), 2),
            "inr": round(float(ledger.get("totals", {}).get("inr", 0.0)), 2),
            "usdc": round(float(ledger.get("totals", {}).get("usdc", 0.0)), 6),
        }
    )

    totals["usdc"] = round(max(float(totals["usdc"]), float(onchain_usdc)), 6)

    btc_total = float(totals["btc"])
    sats_total = int(totals["sats"])
    usd_total = float(totals["usd"])
    inr_total = float(totals["inr"])
    usdc_total = float(totals["usdc"])

    usd_from_inr = inr_total / usd_inr if usd_inr > 0 else 0.0
    combined_btc = (
        btc_total + (sats_total / SATS_PER_BTC) + ((usd_total + usdc_total + usd_from_inr) / btc_price)
    )
    combined_sats = int(round(combined_btc * SATS_PER_BTC))
    combined_usd = combined_btc * btc_price
    combined_inr = combined_usd * usd_inr

    target_btc = float(ledger.get("target_btc", 1.0))
    target_sats = int(ledger.get("target_sats", SATS_PER_BTC))
    progress_pct = (combined_btc / target_btc * 100.0) if target_btc > 0 else 0.0
    remaining_btc = max(0.0, target_btc - combined_btc)
    remaining_sats = max(0, target_sats - combined_sats)

    by_track: dict[str, dict[str, Any]] = {}
    by_rail: dict[str, dict[str, Any]] = {}

    for entry in entries:
        track = str(entry.get("track") or "unspecified")
        cur = str(entry.get("currency", "")).upper()
        amt = float(entry.get("amount", 0.0))
        rail = str(entry.get("rail") or DEFAULT_RAIL_BY_CURRENCY.get(cur, "unspecified"))

        track_bucket = by_track.setdefault(track, _empty_bucket())
        _add_to_bucket(track_bucket, amt, cur, btc_price, usd_inr)

        rail_bucket = by_rail.setdefault(rail, _empty_bucket())
        _add_to_bucket(rail_bucket, amt, cur, btc_price, usd_inr)

    raw_txs: list[dict[str, Any]] = list((tx_store or {}).get("transactions") or [])
    public_txs = [tx for tx in raw_txs if str(tx.get("category") or "") != "self_test"]
    probe_usdc = round(
        sum(
            float(tx.get("amount_usdc") or 0.0)
            for tx in public_txs
            if str(tx.get("category") or "") in ("verification_probe", "directory_probe")
        ),
        6,
    )
    external_sales_usdc = round(
        sum(
            float(tx.get("amount_usdc") or 0.0)
            for tx in public_txs
            if str(tx.get("category") or "") == "external_buyer"
        ),
        6,
    )
    total_recorded_usdc = round(probe_usdc + external_sales_usdc, 6)
    probe_count = sum(
        1 for tx in public_txs if str(tx.get("category") or "") in ("verification_probe", "directory_probe")
    )
    external_count = sum(1 for tx in public_txs if str(tx.get("category") or "") == "external_buyer")
    revenue_breakdown = {
        "total_recorded_usdc": total_recorded_usdc,
        "verification_probes_usdc": probe_usdc,
        "external_sales_usdc": external_sales_usdc,
        "unattributed_usdc": round(max(0.0, float(onchain_usdc) - total_recorded_usdc), 6),
        "tx_count": len(public_txs),
        "verification_probe_count": probe_count,
        "external_sale_count": external_count,
    }
    explorer_addr_url = f"https://basescan.org/address/{usdc_address}#tokentxns" if usdc_address else ""

    return {
        "generated_at": utc_now_iso(),
        "ledger_updated_at": ledger.get("updated_at", ""),
        "active_task": "Task #1 (1.0 BTC)",
        "target_btc": target_btc,
        "target_sats": target_sats,
        "btc_price_usd": round(btc_price, 2),
        "price_source": price_source,
        "usd_inr_rate": round(usd_inr, 2),
        "fx_source": fx_source,
        "totals": totals,
        "combined": {
            "btc_equivalent": round(combined_btc, 8),
            "sats_equivalent": combined_sats,
            "usd_equivalent": round(combined_usd, 4),
            "inr_equivalent": round(combined_inr, 2),
            "remaining_btc": round(remaining_btc, 8),
            "remaining_sats": remaining_sats,
            "progress_percent": round(progress_pct, 4),
        },
        "onchain_base_usdc": {
            "address": usdc_address,
            "balance": round(onchain_usdc, 6),
            "source": usdc_source,
            "explorer_url": explorer_addr_url,
            "revenue_breakdown": revenue_breakdown,
        },
        "entry_count": len(entries),
        "by_track": by_track,
        "by_rail": by_rail,
        "recent_entries": list(reversed(entries[-10:])),
        "recent_transactions": public_txs[:50],
    }


def write_status_file(metrics: dict[str, Any]) -> None:
    """Persist computed treasury metrics to STATUS.json."""
    save_json(STATUS_PATH, metrics)


def render_progress_bar(percent: float, width: int = 32) -> str:
    """Render an ASCII progress bar safe for any terminal encoding."""
    clamped = max(0.0, min(100.0, percent))
    filled = int(round((clamped / 100.0) * width))
    empty = max(0, width - filled)
    return "[" + ("#" * filled) + ("-" * empty) + "]"


def mask_value(value: str) -> str:
    """Mask sensitive parts of addresses/links while keeping readiness clear."""
    text = value.strip()
    if not text:
        return "(empty)"
    if any(marker in text for marker in PLACEHOLDER_MARKERS):
        return text
    if len(text) <= 14:
        return text[:3] + "..." + text[-3:]
    return text[:8] + "..." + text[-6:]


def destination_status(value: str) -> str:
    """Return readiness label for a configured payout destination."""
    text = value.strip()
    if not text:
        return "MISSING"
    if any(marker in text for marker in PLACEHOLDER_MARKERS):
        return "PLACEHOLDER (update in vault.config.json)"
    return "READY"


def build_handover_markdown(
    ledger: dict[str, Any],
    metrics: dict[str, Any],
    vault: dict[str, Any],
) -> str:
    """Build complete HANDOVER.md report."""
    totals = metrics["totals"]
    combined = metrics["combined"]
    entries: list[dict[str, Any]] = ledger.get("entries", [])
    by_track: dict[str, dict[str, Any]] = metrics["by_track"]
    by_rail: dict[str, dict[str, Any]] = metrics["by_rail"]

    lines: list[str] = [
        "# GoldRush Treasury Handover & Audit Report",
        "",
        f"- **Generated (UTC):** `{metrics['generated_at']}`",
        f"- **Ledger Updated (UTC):** `{metrics['ledger_updated_at']}`",
        f"- **Active Milestone:** `{metrics.get('active_task', 'Task #1 (1.0 BTC)')}`",
        "",
        "---",
        "",
        "## 1. Executive Multi-Currency Vault Summary",
        "",
        "| Metric | Value |",
        "|---|---|",
        f"| **On-Chain BTC** | `{totals['btc']:.8f} BTC` |",
        f"| **Lightning / Sats** | `{totals['sats']:,} sats` (`{totals['sats'] / SATS_PER_BTC:.8f} BTC`) |",
        f"| **USD** | `${totals['usd']:,.2f}` |",
        f"| **INR** | `INR {totals['inr']:,.2f}` |",
        f"| **USDC** | `{totals['usdc']:,.2f} USDC` |",
        f"| **Combined Value (USD / INR / BTC)** | `${combined['usd_equivalent']:,.2f}` / `INR {combined['inr_equivalent']:,.2f}` / `{combined['btc_equivalent']:.8f} BTC` |",
        f"| **Live Rates Used** | `BTC/USD ${metrics['btc_price_usd']:,.2f}` (`{metrics['price_source']}`) · `USD/INR {metrics['usd_inr_rate']:,.2f}` (`{metrics['fx_source']}`) |",
        f"| **Task #1 Progress (1.0 BTC)** | `{combined['progress_percent']:.2f}%` |",
        "",
        "---",
        "",
        "## 2. Configured Central Vault Destinations",
        "",
        "Source: [`vault.config.json`](vault.config.json)",
        "",
        "| Rail / Destination | Configured Value (Masked) | Status |",
        "|---|---|---|",
    ]

    top_destinations = [
        ("On-Chain BTC (`btc_address`)", str(vault.get("btc_address", ""))),
        ("Lightning (`lightning_address`)", str(vault.get("lightning_address", ""))),
        ("BTCPay / LNbits (`btcpay_or_lnbits_url`)", str(vault.get("btcpay_or_lnbits_url", ""))),
        ("Self-Custody USDC (`usdc_address`)", str(vault.get("usdc_address", ""))),
        ("Cold Storage (`cold_storage_address`)", str(vault.get("cold_storage_address", ""))),
    ]
    for label, val in top_destinations:
        lines.append(f"| {label} | `{mask_value(val)}` | {destination_status(val)} |")

    lines.extend([
        "",
        "---",
        "",
        "## 3. Breakdown by Track and Payout Rail",
        "",
        "### By Track",
        "",
        "| Track | Entries | BTC | Sats | USD | USDC | Combined BTC Eq. | Combined USD Eq. |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ])
    if by_track:
        for track_name in sorted(by_track):
            b = by_track[track_name]
            lines.append(
                f"| `{track_name}` | {b['entries']} | {b['btc']:.8f} | {b['sats']:,} | "
                f"${b['usd']:,.2f} | {b['usdc']:,.2f} | {b['btc_equivalent']:.8f} | ${b['usd_equivalent']:,.2f} |"
            )
    else:
        lines.append("| — | 0 | 0.00000000 | 0 | $0.00 | 0.00 | 0.00000000 | $0.00 |")

    lines.extend([
        "",
        "### By Payout Rail",
        "",
        "| Rail | Entries | BTC | Sats | USD | USDC | Combined BTC Eq. | Combined USD Eq. |",
        "|---|---:|---:|---:|---:|---:|---:|---:|",
    ])
    if by_rail:
        for rail_name in sorted(by_rail):
            b = by_rail[rail_name]
            lines.append(
                f"| `{rail_name}` | {b['entries']} | {b['btc']:.8f} | {b['sats']:,} | "
                f"${b['usd']:,.2f} | {b['usdc']:,.2f} | {b['btc_equivalent']:.8f} | ${b['usd_equivalent']:,.2f} |"
            )
    else:
        lines.append("| — | 0 | 0.00000000 | 0 | $0.00 | 0.00 | 0.00000000 | $0.00 |")

    lines.extend([
        "",
        "---",
        "",
        "## 4. Complete Audit Log",
        "",
        "| ID | Timestamp (UTC) | Track | Rail | Amount | Currency | Source / Description | Tx / Proof |",
        "|---|---|---|---|---:|---|---|---|",
    ])
    if entries:
        for idx, entry in enumerate(entries, start=1):
            eid = entry.get("id") or f"entry-{idx:04d}"
            ts = entry.get("timestamp", "")
            track = entry.get("track", "")
            rail = entry.get("rail", "")
            amt = entry.get("amount", 0)
            cur = str(entry.get("currency", "")).upper()
            amt_str = f"{int(round(float(amt))):,}" if cur == "SATS" else f"{float(amt):g}"
            src = str(entry.get("source", "")).replace("|", "/")
            tx = str(entry.get("tx", "") or "—").replace("|", "/")
            lines.append(
                f"| `{eid}` | `{ts}` | `{track}` | `{rail}` | {amt_str} | `{cur}` | {src} | `{tx}` |"
            )
    else:
        lines.append("| — | — | — | — | 0 | — | *No payouts recorded yet* | — |")

    cold_addr = str(vault.get("cold_storage_address", "bc1q_REPLACE_WITH_COLD_STORAGE_ADDRESS"))
    ln_addr = str(vault.get("lightning_address", "you@getalby.com"))
    usdc_addr = str(vault.get("usdc_address", "0x_OR_SOL_REPLACE_WITH_YOUR_USDC_ADDRESS"))
    btc_addr = str(vault.get("btc_address", "bc1q_REPLACE_WITH_YOUR_BITCOIN_ADDRESS"))

    lines.extend([
        "",
        "---",
        "",
        "## 5. Self-Custody Sweep & Handover Checklist (Zero-KYC)",
        "",
        "1. **Sweep Self-Custodial Lightning Sats to On-Chain BTC:**",
        f"   - Sweep accumulated Lightning sats (`{totals['sats']:,} sats`) from `{ln_addr}` / BTCPay Server / LNbits to on-chain BTC via submarine swap (e.g., Boltz, Phoenix, or Breez — no ID/KYC required).",
        "2. **Swap Permissionless USDC to Native BTC (DEX / Atomic Swap):**",
        f"   - If holding any self-custodial USDC (`{totals['usdc']:,.2f} USDC`) at `{usdc_addr}`, swap via permissionless DEX / cross-chain atomic swap (THORSwap / Chainflip / Boltz) into native BTC.",
        "3. **Consolidate to Cold Storage & Archive Proof Txids:**",
        f"   - Consolidate on-chain BTC from `{btc_addr}` into `cold_storage_address` (`{cold_addr}`).",
        "   - Verify final UTXO confirmation (1+ blocks), record all sweep transaction IDs (`--tx <txid>`), and archive this `HANDOVER.md` alongside `ledger.json`.",
        "",
    ])
    return "\n".join(lines)


def write_handover_file(
    ledger: dict[str, Any], metrics: dict[str, Any], vault: dict[str, Any]
) -> None:
    """Write HANDOVER.md to treasury directory."""
    content = build_handover_markdown(ledger, metrics, vault)
    HANDOVER_PATH.write_text(content, encoding="utf-8")


def print_status(metrics: dict[str, Any]) -> None:
    """Print human-readable status summary with ASCII progress bar."""
    combined = metrics["combined"]
    totals = metrics["totals"]
    bar = render_progress_bar(combined["progress_percent"])

    print("GoldRush Treasury Status")
    print("=" * 60)
    print(
        f"Progress: {bar} {combined['progress_percent']:.2f}% of {metrics['target_btc']:.8f} BTC"
    )
    print(
        f"Combined: ${combined['usd_equivalent']:,.4f} USD | INR {combined['inr_equivalent']:,.2f} | "
        f"{combined['btc_equivalent']:.8f} BTC ({combined['sats_equivalent']:,} sats)"
    )
    print(
        f"Rates   : BTC/USD ${metrics['btc_price_usd']:,.2f} ({metrics['price_source']}) | "
        f"USD/INR {metrics['usd_inr_rate']:,.2f} ({metrics['fx_source']})"
    )
    print(
        f"Raw     : {totals['btc']:.8f} BTC | {totals['sats']:,} sats | "
        f"${totals['usd']:,.2f} USD | INR {totals['inr']:,.2f} | {totals['usdc']:,.6f} USDC"
    )
    base_info = metrics.get("onchain_base_usdc") or {}
    if base_info.get("address"):
        print(
            f"BaseUSDC: {base_info['balance']:,.6f} USDC ({base_info.get('source', 'unknown')}) @ {base_info['address']}"
        )
    print(
        f"Remain  : {combined['remaining_btc']:.8f} BTC ({combined['remaining_sats']:,} sats)"
    )

    if metrics["by_track"]:
        print("\nBy Track:")
        for track, data in sorted(metrics["by_track"].items()):
            print(
                f"  - {track}: {data['btc_equivalent']:.8f} BTC "
                f"(${data['usd_equivalent']:,.2f}, {data['entries']} entries)"
            )

    if metrics["by_rail"]:
        print("\nBy Rail:")
        for rail, data in sorted(metrics["by_rail"].items()):
            print(
                f"  - {rail}: {data['btc_equivalent']:.8f} BTC "
                f"(${data['usd_equivalent']:,.2f}, {data['entries']} entries)"
            )

    print(f"\nWrote {STATUS_PATH}")


def cmd_status(_args: argparse.Namespace) -> int:
    """Handle `treasury.py status`."""
    ledger = load_ledger()
    vault = load_json(VAULT_CONFIG_PATH, default={})
    usdc_address = str(vault.get("usdc_address") or "").strip()
    btc_price, price_source = fetch_btc_price()
    usd_inr, fx_source = fetch_usd_inr_rate()
    onchain_usdc, usdc_source = fetch_base_usdc_balance(usdc_address)
    tx_store = sync_base_usdc_transactions(usdc_address)
    metrics = compute_metrics(
        ledger,
        btc_price,
        price_source,
        usd_inr,
        fx_source,
        usdc_address,
        onchain_usdc,
        usdc_source,
        tx_store=tx_store,
    )
    write_status_file(metrics)
    print_status(metrics)
    return 0


def cmd_handover(_args: argparse.Namespace) -> int:
    """Handle `treasury.py handover`."""
    ledger = load_ledger()
    vault = load_json(VAULT_CONFIG_PATH, default={})
    usdc_address = str(vault.get("usdc_address") or "").strip()
    btc_price, price_source = fetch_btc_price()
    usd_inr, fx_source = fetch_usd_inr_rate()
    onchain_usdc, usdc_source = fetch_base_usdc_balance(usdc_address)
    tx_store = sync_base_usdc_transactions(usdc_address)
    metrics = compute_metrics(
        ledger,
        btc_price,
        price_source,
        usd_inr,
        fx_source,
        usdc_address,
        onchain_usdc,
        usdc_source,
        tx_store=tx_store,
    )
    write_status_file(metrics)
    write_handover_file(ledger, metrics, vault)
    print(f"Generated {HANDOVER_PATH}")
    print(
        f"Combined: ${metrics['combined']['usd_equivalent']:,.2f} | INR {metrics['combined']['inr_equivalent']:,.2f} | "
        f"{metrics['combined']['btc_equivalent']:.8f} BTC"
    )
    return 0


def cmd_record(args: argparse.Namespace) -> int:
    """Handle `treasury.py record`."""
    currency = args.currency.upper()
    amount = float(args.amount)
    if amount <= 0:
        print("Error: --amount must be greater than 0.", file=sys.stderr)
        return 1

    ledger = load_ledger()
    vault = load_json(VAULT_CONFIG_PATH, default={})
    entries: list[dict[str, Any]] = ledger["entries"]

    rail = args.rail.strip() if args.rail else DEFAULT_RAIL_BY_CURRENCY[currency]
    normalized_amount: int | float = int(round(amount)) if currency == "SATS" else amount

    entry = {
        "id": f"entry-{len(entries) + 1:04d}",
        "timestamp": utc_now_iso(),
        "track": args.track.strip(),
        "amount": normalized_amount,
        "currency": currency,
        "source": args.source.strip(),
        "rail": rail,
        "tx": args.tx.strip() if args.tx else "",
    }
    entries.append(entry)
    ledger["totals"] = recalculate_totals(entries)
    ledger["updated_at"] = entry["timestamp"]
    save_json(LEDGER_PATH, ledger)

    btc_price, price_source = fetch_btc_price()
    usd_inr, fx_source = fetch_usd_inr_rate()
    metrics = compute_metrics(ledger, btc_price, price_source, usd_inr, fx_source)
    write_status_file(metrics)
    write_handover_file(ledger, metrics, vault)

    print(
        f"Recorded {entry['id']}: {normalized_amount} {currency} "
        f"on track '{entry['track']}' via rail '{rail}'"
    )
    print_status(metrics)
    print(f"Refreshed {HANDOVER_PATH}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    """Build CLI argument parser."""
    parser = argparse.ArgumentParser(
        description="GoldRush Treasury CLI — track BTC, sats, USD, INR, and USDC in one central vault."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    subparsers.add_parser("status", help="Compute live multi-currency status and write STATUS.json.")
    subparsers.add_parser("handover", help="Generate HANDOVER.md custody & audit report.")

    rec = subparsers.add_parser("record", help="Record a new payout entry into ledger.json.")
    rec.add_argument("--track", required=True, help="Track name (e.g. funding-arb, spot-arb, defi-yield).")
    rec.add_argument("--amount", required=True, type=float, help="Positive payout amount.")
    rec.add_argument(
        "--currency",
        required=True,
        type=str.upper,
        choices=["BTC", "SATS", "USD", "INR", "USDC"],
        help="Currency unit: BTC, SATS, USD, INR, or USDC.",
    )
    rec.add_argument("--source", required=True, help="Description of payout source.")
    rec.add_argument("--rail", default="", help="Payout rail (lightning, btc, stripe, usdc, bounty, etc.).")
    rec.add_argument("--tx", default="", help="Optional transaction ID or payment reference.")

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "status":
        return cmd_status(args)
    if args.command == "handover":
        return cmd_handover(args)
    if args.command == "record":
        return cmd_record(args)
    parser.print_help()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
