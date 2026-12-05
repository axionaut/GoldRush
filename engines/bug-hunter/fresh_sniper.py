#!/usr/bin/env python3
"""Fresh (<2h / 24h) Zero-Competition GitHub Bounty Issue Sniper (EXP-011).

Zero-dependency Python 3 script (standard library only) that queries GitHub's
public search API (`api.github.com/search/issues`) for open issues created in
the last 24 hours with:
  - zero comments (`comments == 0`)
  - zero competing pull requests (filters out PRs, uses `-linked:pr`, and
    verifies `/timeline` cross-references within rate-limit budget)
  - non-bot authors (excludes `[bot]` / `Bot` accounts)
  - genuine paid bounty signals: explicit bounty labels (`bounty`,
    `💎 Bounty`, `💰 bounty`, `Bounty`) OR `bounty` paired with explicit
    payout signals (`USDC`, `USD`, `sats`, `BTC`, `ETH`, `XMR`, `reward`,
    `prize`, or `$amount`) in title/body.

Flags issues younger than 2 hours (`<2h`) as `SNIPE_NOW` and writes structured
output to `engines/bug-hunter/SNIPER_RESULTS.json`.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
OUTPUT_PATH = HERE / "SNIPER_RESULTS.json"

USER_AGENT = "GoldRush-FreshSniper/1.0"
HTTP_TIMEOUT_SEC = 10
WINDOW_HOURS = 24
SNIPE_NOW_MINUTES = 120
MAX_TIMELINE_CHECKS = 12

EXPLICIT_BOUNTY_LABELS = {
    "bounty",
    "💎 bounty",
    "💰 bounty",
}
BOUNTY_WORD_RE = re.compile(r"\bbounty\b", re.IGNORECASE)
PAYOUT_TERMS = ("usdc", "usd", "sats", "btc", "eth", "xmr", "reward", "prize")
PAYOUT_PATTERNS = {
    term: re.compile(rf"\b{re.escape(term)}\b", re.IGNORECASE) for term in PAYOUT_TERMS
}
USD_AMOUNT_RE = re.compile(r"\$\s*\d+(?:,\d{3})*(?:\.\d+)?\b")

SKIP_REPOS = {
    "bad-antics/lateralus-lang",  # Stalled since May 2026 (LESSONS.json PERMANENT_SKIP)
}

REPO_FROM_URL_RE = re.compile(r"https?://api\.github\.com/repos/([^/]+/[^/]+)")


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def parse_iso_dt(value: Any) -> dt.datetime | None:
    if not value:
        return None
    try:
        return dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def github_headers(accept: str = "application/vnd.github+json") -> dict[str, str]:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": accept,
        "X-GitHub-Api-Version": "2022-11-28",
    }
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_json_with_headers(
    url: str, timeout: int = HTTP_TIMEOUT_SEC
) -> tuple[Any, dict[str, str]]:
    req = urllib.request.Request(url, headers=github_headers())
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        meta = {k.lower(): v for k, v in resp.headers.items()}
        return json.loads(raw), meta


def build_queries(since_iso: str) -> list[tuple[str, str]]:
    base = f"is:issue is:open comments:0 -linked:pr created:>={since_iso}"
    return [
        (
            "label_bounty",
            f'{base} label:bounty,"💎 Bounty","💰 bounty",Bounty',
        ),
        (
            "bounty_payout_candidates",
            f"{base} bounty",
        ),
    ]


def is_bot_author(item: dict[str, Any]) -> bool:
    user_obj = item.get("user")
    if not isinstance(user_obj, dict):
        return False
    login = str(user_obj.get("login") or "").strip().lower()
    user_type = str(user_obj.get("type") or "").strip().lower()
    return login.endswith("[bot]") or user_type == "bot"


def extract_bounty_signals(
    title: str, body: str, labels: list[str]
) -> tuple[bool, list[str]]:
    """Return (is_genuine_bounty, matched_signals).

    Requires either an explicit bounty label or the word `bounty` paired with
    at least one concrete payout signal in the title/body.
    """
    matched: list[str] = []
    has_explicit_label = any(lbl.strip().lower() in EXPLICIT_BOUNTY_LABELS for lbl in labels)
    if has_explicit_label:
        matched.append("label:bounty")

    haystack = f"{title}\n{body[:4000]}"
    has_bounty_word = bool(BOUNTY_WORD_RE.search(haystack))
    if has_bounty_word:
        matched.append("bounty")

    payout_hits = [term for term, pat in PAYOUT_PATTERNS.items() if pat.search(haystack)]
    if USD_AMOUNT_RE.search(haystack):
        payout_hits.append("usd_amount")
    matched.extend(payout_hits)

    is_genuine = has_explicit_label or (has_bounty_word and bool(payout_hits))
    return is_genuine, matched


def count_linked_prs_via_timeline(
    repo_full_name: str, issue_number: int
) -> tuple[int | None, int | None]:
    """Check issue timeline for cross-referenced PRs without burning rate limit."""
    url = (
        f"https://api.github.com/repos/{repo_full_name}"
        f"/issues/{issue_number}/timeline?per_page=30"
    )
    try:
        events, headers = fetch_json_with_headers(url, timeout=8)
    except urllib.error.HTTPError as exc:
        rem_raw = exc.headers.get("x-ratelimit-remaining") if exc.headers else None
        rem = int(rem_raw) if rem_raw and rem_raw.isdigit() else None
        return None, rem
    except Exception:
        return None, None

    remaining_raw = headers.get("x-ratelimit-remaining")
    remaining = int(remaining_raw) if remaining_raw and remaining_raw.isdigit() else None

    if not isinstance(events, list):
        return None, remaining

    linked_prs = 0
    for ev in events:
        if not isinstance(ev, dict):
            continue
        if ev.get("event") in ("cross-referenced", "connected"):
            source = ev.get("source") or {}
            issue_obj = source.get("issue") if isinstance(source, dict) else None
            if isinstance(issue_obj, dict) and issue_obj.get("pull_request"):
                linked_prs += 1
        elif ev.get("event") == "referenced" and ev.get("commit_id"):
            # Direct commit reference can indicate active work, though not always a PR.
            pass
    return linked_prs, remaining


def main() -> int:
    started = time.monotonic()
    now = utc_now()
    since_dt = now - dt.timedelta(hours=WINDOW_HOURS)
    since_iso = since_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    queries = build_queries(since_iso)
    seen_ids: set[int] = set()
    raw_items: list[tuple[str, dict[str, Any]]] = []
    queries_status: dict[str, str] = {}
    search_rate_remaining: int | None = None

    for idx, (qname, qstr) in enumerate(queries):
        encoded_q = urllib.parse.quote(qstr, safe=":")
        url = (
            "https://api.github.com/search/issues"
            f"?q={encoded_q}&sort=created&order=desc&per_page=100"
        )
        try:
            data, headers = fetch_json_with_headers(url)
            rem = headers.get("x-ratelimit-remaining")
            if rem and rem.isdigit():
                search_rate_remaining = int(rem)
            items = data.get("items") or [] if isinstance(data, dict) else []
            total = data.get("total_count", len(items)) if isinstance(data, dict) else 0
            added = 0
            for item in items:
                if not isinstance(item, dict):
                    continue
                if "pull_request" in item:
                    continue
                if int(item.get("comments") or 0) != 0:
                    continue
                if is_bot_author(item):
                    continue
                iid = int(item.get("id") or 0)
                if iid and iid in seen_ids:
                    continue
                if iid:
                    seen_ids.add(iid)
                raw_items.append((qname, item))
                added += 1
            queries_status[qname] = f"OK (total={total}, kept={added})"
        except urllib.error.HTTPError as exc:
            queries_status[qname] = f"HTTP {exc.code}: {exc.reason}"
        except Exception as exc:
            queries_status[qname] = f"ERR: {exc}"

        if idx < len(queries) - 1:
            time.sleep(0.35)

    # Sort newest first before spending limited core timeline checks.
    raw_items.sort(
        key=lambda pair: str(pair[1].get("created_at") or ""),
        reverse=True,
    )

    candidates: list[dict[str, Any]] = []
    timeline_checks_done = 0
    core_rate_remaining: int | None = None

    for query_tag, item in raw_items:
        created_dt = parse_iso_dt(item.get("created_at"))
        if created_dt is None or created_dt < since_dt:
            continue
        age_minutes = round((now - created_dt).total_seconds() / 60.0, 1)
        age_hours = round(age_minutes / 60.0, 2)
        if age_minutes < 0:
            age_minutes = 0.0
            age_hours = 0.0

        title = str(item.get("title") or "").strip()
        body = str(item.get("body") or "")
        labels = [
            str(lbl.get("name") or "").strip()
            for lbl in (item.get("labels") or [])
            if isinstance(lbl, dict) and lbl.get("name")
        ]
        if is_bot_author(item):
            continue
        is_genuine, matched_keywords = extract_bounty_signals(title, body, labels)
        if not is_genuine:
            continue

        repo_url = str(item.get("repository_url") or "")
        repo_match = REPO_FROM_URL_RE.search(repo_url)
        repo_name = repo_match.group(1) if repo_match else ""
        if repo_name.lower() in SKIP_REPOS:
            continue
        issue_number = int(item.get("number") or 0)

        linked_prs: int | None = None
        can_check_timeline = (
            bool(repo_name)
            and issue_number > 0
            and timeline_checks_done < MAX_TIMELINE_CHECKS
            and (core_rate_remaining is None or core_rate_remaining > 5)
        )
        if can_check_timeline:
            linked_prs, rem = count_linked_prs_via_timeline(repo_name, issue_number)
            timeline_checks_done += 1
            if rem is not None:
                core_rate_remaining = rem
            if linked_prs is not None and linked_prs > 0:
                continue

        priority = "SNIPE_NOW" if age_minutes < SNIPE_NOW_MINUTES else "WATCH_24H"
        user_obj = item.get("user") or {}
        author = str(user_obj.get("login") or "") if isinstance(user_obj, dict) else ""

        candidates.append(
            {
                "priority": priority,
                "snipe_now": priority == "SNIPE_NOW",
                "age_minutes": age_minutes,
                "age_hours": age_hours,
                "repo": repo_name,
                "number": issue_number,
                "title": title,
                "html_url": str(item.get("html_url") or ""),
                "author": author,
                "created_at": str(item.get("created_at") or ""),
                "comments": int(item.get("comments") or 0),
                "linked_prs": linked_prs,
                "linked_pr_check": "verified_zero" if linked_prs == 0 else "search_filter_only",
                "labels": labels,
                "matched_keywords": matched_keywords,
                "query_source": query_tag,
            }
        )

    candidates.sort(
        key=lambda c: (
            1 if c["priority"] == "SNIPE_NOW" else 0,
            -float(c["age_minutes"]),
        ),
        reverse=True,
    )

    snipe_now = [c for c in candidates if c["snipe_now"]]
    runtime_sec = round(time.monotonic() - started, 2)

    payload = {
        "engine": "fresh-issue-sniper",
        "experiment_id": "EXP-011",
        "updated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "window_hours": WINDOW_HOURS,
        "snipe_now_threshold_hours": 2,
        "runtime_sec": runtime_sec,
        "queries_status": queries_status,
        "rate_limit": {
            "search_remaining": search_rate_remaining,
            "core_remaining": core_rate_remaining,
            "timeline_checks_done": timeline_checks_done,
        },
        "total_candidates": len(candidates),
        "snipe_now_count": len(snipe_now),
        "snipe_now": snipe_now,
        "candidates": candidates,
    }

    OUTPUT_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    print(
        f"[fresh-sniper] window=24h candidates={len(candidates)} "
        f"snipe_now={len(snipe_now)} timeline_checks={timeline_checks_done} "
        f"runtime={runtime_sec}s -> {OUTPUT_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
