#!/usr/bin/env python3
"""Append a timestamped event to data/activity.json for the GoldRush Command Center."""

from __future__ import annotations

import argparse
import datetime as dt
import json
import uuid
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ACTIVITY_PATH = ROOT_DIR / "data" / "activity.json"
MAX_ENTRIES = 100


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def load_activity() -> dict:
    if ACTIVITY_PATH.exists():
        try:
            data = json.loads(ACTIVITY_PATH.read_text(encoding="utf-8"))
            if isinstance(data, dict) and isinstance(data.get("entries"), list):
                return data
        except Exception:
            pass
    return {"updated_at": utc_now_iso(), "entries": []}


def main() -> int:
    parser = argparse.ArgumentParser(description="Log a GoldRush live activity entry.")
    parser.add_argument(
        "--category",
        required=True,
        choices=["sprint", "bounty", "scout", "treasury", "deploy"],
        help="Event category badge.",
    )
    parser.add_argument("--title", required=True, help="Short event headline.")
    parser.add_argument("--detail", required=True, help="Concise event summary.")
    parser.add_argument("--link", default="", help="Optional relative path or URL.")
    args = parser.parse_args()

    payload = load_activity()
    now = utc_now_iso()
    entry = {
        "id": f"evt-{uuid.uuid4().hex[:10]}",
        "timestamp": now,
        "category": args.category,
        "title": args.title.strip(),
        "detail": args.detail.strip(),
        "link": args.link.strip(),
    }

    entries = [entry] + payload.get("entries", [])
    payload["updated_at"] = now
    payload["entries"] = entries[:MAX_ENTRIES]

    ACTIVITY_PATH.parent.mkdir(parents=True, exist_ok=True)
    ACTIVITY_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    print(f"Logged [{entry['category']}] {entry['title']} -> {ACTIVITY_PATH}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
