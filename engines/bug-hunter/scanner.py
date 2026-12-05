#!/usr/bin/env python3
"""Zero-KYC Crypto Bug-Bounty & Audit Scope Scanner.

Read-only hourly scanner (Python 3 stdlib only, <20s runtime) that aggregates live,
active, zero-KYC smart-contract bug bounties and audit contests from public APIs:
  1. Immunefi (open-source GitHub-linked scopes via public JSON registry)
  2. Cantina (live zero-KYC bounties & competitions API)
  3. Sherlock (running public contests API)
  4. Code4rena (active bug-bounty repositories via GitHub org API)

Preserves verified audit records (`repos_audited`, `verified_findings`) stored in
RESULTS.json across scheduled hourly runs.
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
RESULTS_PATH = HERE / "RESULTS.json"

USER_AGENT = "GoldRush-BugHunter/1.0"
HTTP_TIMEOUT_SEC = 8
MAX_ACTIVE_CONTESTS = 25

IMMUNEFI_JSON_URL = (
    "https://raw.githubusercontent.com/infosec-us-team/"
    "Immunefi-Bug-Bounty-Programs-Unofficial/main/projects.json"
)
CANTINA_BOUNTIES_URL = "https://cantina.xyz/api/v0/bounties"
CANTINA_COMPETITIONS_URL = "https://cantina.xyz/api/v0/competitions"
SHERLOCK_RUNNING_URL = "https://audits.sherlock.xyz/api/contests?status=RUNNING&per_page=25"
CODE4RENA_REPOS_URL = (
    "https://api.github.com/orgs/code-423n4/repos?sort=pushed&direction=desc&per_page=20"
)

GITHUB_REPO_RE = re.compile(r"https?://github\.com/([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)")


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def fetch_json(url: str, timeout: int = HTTP_TIMEOUT_SEC) -> Any:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/json",
    }
    if "api.github.com" in url:
        token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
        if token:
            headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def normalize_github_repos(urls: list[str]) -> list[str]:
    seen: set[str] = set()
    repos: list[str] = []
    for raw in urls:
        if not raw:
            continue
        m = GITHUB_REPO_RE.search(str(raw))
        if not m:
            continue
        slug = m.group(1).removesuffix(".git")
        repo_url = f"https://github.com/{slug}"
        if repo_url not in seen:
            seen.add(repo_url)
            repos.append(repo_url)
    return repos


def parse_iso_dt(value: Any) -> dt.datetime | None:
    if not value:
        return None
    try:
        return dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def scan_immunefi(now: dt.datetime) -> tuple[list[dict[str, Any]], int, str]:
    data = fetch_json(IMMUNEFI_JSON_URL, timeout=10)
    if not isinstance(data, list):
        return [], 0, "ERR: unexpected JSON payload"

    targets: list[dict[str, Any]] = []
    scanned = 0
    for item in data:
        if not isinstance(item, dict):
            continue
        scanned += 1
        if item.get("kyc") or item.get("isPaused") or item.get("inviteOnly"):
            continue

        end_raw = item.get("endDate")
        end_dt = parse_iso_dt(end_raw)
        if end_dt is not None and end_dt <= now:
            continue

        raw_gh: list[str] = []
        if item.get("githubUrl"):
            raw_gh.append(str(item["githubUrl"]))
        for asset in item.get("assets") or []:
            if isinstance(asset, dict) and asset.get("url"):
                raw_gh.append(str(asset["url"]))

        gh_repos = normalize_github_repos(raw_gh)
        if not gh_repos:
            continue

        try:
            max_bounty = float(item.get("maxBounty") or 0.0)
        except (TypeError, ValueError):
            max_bounty = 0.0

        slug = str(item.get("slug") or "").strip()
        name = str(item.get("project") or slug or "Unknown").strip()
        url = (
            f"https://immunefi.com/bug-bounty/{slug}/information/"
            if slug
            else "https://immunefi.com/bug-bounty/"
        )

        targets.append(
            {
                "name": name,
                "url": url,
                "prize_pool": int(max_bounty) if max_bounty.is_integer() else max_bounty,
                "payout": f"Up to ${max_bounty:,.0f} USD",
                "source": "Immunefi",
                "deadline": str(end_raw) if end_raw else "ongoing",
                "status": "live",
                "kyc_required": False,
                "github_repos": gh_repos[:5],
            }
        )

    return targets, scanned, f"OK ({len(targets)} open-source zero-KYC / {scanned} total)"


def scan_cantina(now: dt.datetime) -> tuple[list[dict[str, Any]], int, str]:
    targets: list[dict[str, Any]] = []
    scanned = 0

    bounties = fetch_json(CANTINA_BOUNTIES_URL, timeout=8)
    if isinstance(bounties, list):
        for item in bounties:
            if not isinstance(item, dict):
                continue
            scanned += 1
            status = str(item.get("status") or "").lower()
            if item.get("kycRequired") is not False:
                continue
            if status not in ("live", "active", "open"):
                continue
            name = str(item.get("name") or "").strip()
            url = str(item.get("url") or "").strip()
            if not name or not url:
                continue

            try:
                pot = float(item.get("totalRewardPot") or 0.0)
            except (TypeError, ValueError):
                pot = 0.0
            ccy = str(item.get("currencyCode") or "USDC").strip()
            timeframe = item.get("timeframe") or {}
            end_raw = timeframe.get("end") if isinstance(timeframe, dict) else None

            raw_gh: list[str] = []
            for ag in item.get("assetGroups") or []:
                if not isinstance(ag, dict) or ag.get("outOfScope"):
                    continue
                for asset in ag.get("assets") or []:
                    if isinstance(asset, dict) and not asset.get("outOfScope"):
                        for key in ("reference", "url", "repository", "repoUrl"):
                            if asset.get(key):
                                raw_gh.append(str(asset[key]))

            targets.append(
                {
                    "name": name,
                    "url": url,
                    "prize_pool": int(pot) if pot.is_integer() else pot,
                    "payout": f"${pot:,.0f} {ccy}" if pot > 0 else "See scope",
                    "source": "Cantina",
                    "deadline": str(end_raw) if end_raw else "ongoing",
                    "status": status,
                    "kyc_required": False,
                    "github_repos": normalize_github_repos(raw_gh)[:5],
                }
            )

    comps = fetch_json(CANTINA_COMPETITIONS_URL, timeout=8)
    if isinstance(comps, list):
        for item in comps:
            if not isinstance(item, dict):
                continue
            scanned += 1
            status = str(item.get("status") or "").lower()
            if item.get("kycRequired") is not False:
                continue
            if status not in ("live", "active", "open", "upcoming"):
                continue
            timeframe = item.get("timeframe") or {}
            end_raw = timeframe.get("end") if isinstance(timeframe, dict) else None
            end_dt = parse_iso_dt(end_raw)
            if end_dt is not None and end_dt <= now:
                continue

            name = str(item.get("name") or "").strip()
            url = str(item.get("url") or "").strip()
            if not name or not url:
                continue
            try:
                pot = float(item.get("totalRewardPot") or 0.0)
            except (TypeError, ValueError):
                pot = 0.0
            ccy = str(item.get("currencyCode") or "USDC").strip()

            targets.append(
                {
                    "name": name,
                    "url": url,
                    "prize_pool": int(pot) if pot.is_integer() else pot,
                    "payout": f"${pot:,.0f} {ccy}" if pot > 0 else "See scope",
                    "source": "Cantina Competition",
                    "deadline": str(end_raw) if end_raw else "ongoing",
                    "status": status,
                    "kyc_required": False,
                    "github_repos": [],
                }
            )

    return targets, scanned, f"OK ({len(targets)} zero-KYC live / {scanned} total)"


def scan_sherlock(now: dt.datetime) -> tuple[list[dict[str, Any]], int, str]:
    data = fetch_json(SHERLOCK_RUNNING_URL, timeout=8)
    if not isinstance(data, dict):
        return [], 0, "ERR: unexpected response"

    items = data.get("items") or []
    targets: list[dict[str, Any]] = []
    for item in items:
        if not isinstance(item, dict) or item.get("private"):
            continue
        try:
            pot = float(item.get("prize_pool") or 0.0)
        except (TypeError, ValueError):
            pot = 0.0
        cid = item.get("id")
        ends_at = item.get("ends_at")
        deadline = (
            dt.datetime.fromtimestamp(int(ends_at), tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            if ends_at
            else "ongoing"
        )
        targets.append(
            {
                "name": str(item.get("title") or f"Sherlock #{cid}"),
                "url": f"https://audits.sherlock.xyz/contests/{cid}" if cid else "https://audits.sherlock.xyz/contests",
                "prize_pool": int(pot) if pot.is_integer() else pot,
                "payout": f"${pot:,.0f} USDC" if pot > 0 else "See contest",
                "source": "Sherlock",
                "deadline": deadline,
                "status": str(item.get("status") or "RUNNING").lower(),
                "kyc_required": False,
                "github_repos": [],
            }
        )

    return targets, len(items), f"OK ({len(targets)} running)"


def scan_code4rena(now: dt.datetime) -> tuple[list[dict[str, Any]], int, str]:
    repos = fetch_json(CODE4RENA_REPOS_URL, timeout=8)
    if not isinstance(repos, list):
        return [], 0, "ERR: unexpected GitHub response"

    targets: list[dict[str, Any]] = []
    for repo in repos:
        if not isinstance(repo, dict) or repo.get("archived"):
            continue
        name = str(repo.get("name") or "")
        lower = name.lower()
        if "submissions-tmp" in lower or lower.endswith("-findings") or lower == "code423n4.com":
            continue
        is_bounty = "bug-bounty" in lower
        if not is_bounty:
            continue

        html_url = str(repo.get("html_url") or "").strip()
        pushed_at = str(repo.get("pushed_at") or "")
        targets.append(
            {
                "name": name.replace("-", " "),
                "url": html_url,
                "prize_pool": 0,
                "payout": "See repo README / C4 bounty scope",
                "source": "Code4rena (GitHub)",
                "deadline": "ongoing",
                "status": "live-bounty",
                "kyc_required": False,
                "github_repos": [html_url] if html_url else [],
                "pushed_at": pushed_at,
            }
        )

    return targets, len(repos), f"OK ({len(targets)} bounty repos / {len(repos)} recent)"


def load_existing_audit_records() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if not RESULTS_PATH.exists():
        return [], []
    try:
        existing = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))
        if not isinstance(existing, dict):
            return [], []
        repos_audited = existing.get("repos_audited")
        verified_findings = existing.get("verified_findings")
        return (
            repos_audited if isinstance(repos_audited, list) else [],
            verified_findings if isinstance(verified_findings, list) else [],
        )
    except Exception:
        return [], []


def main() -> int:
    started = time.monotonic()
    now = utc_now()

    sources = [
        ("immunefi", scan_immunefi),
        ("cantina", scan_cantina),
        ("sherlock", scan_sherlock),
        ("code4rena", scan_code4rena),
    ]

    all_targets: list[dict[str, Any]] = []
    scopes_scanned = 0
    sources_status: dict[str, str] = {}

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        future_map = {pool.submit(fn, now): name for name, fn in sources}
        for fut in concurrent.futures.as_completed(future_map):
            name = future_map[fut]
            try:
                rows, count, status = fut.result()
                all_targets.extend(rows)
                scopes_scanned += count
                sources_status[name] = status
            except urllib.error.HTTPError as exc:
                sources_status[name] = f"HTTP {exc.code}: {exc.reason}"
            except Exception as exc:
                sources_status[name] = f"ERR: {exc}"

    all_targets.sort(
        key=lambda t: (
            float(t.get("prize_pool") or 0),
            1 if t.get("github_repos") else 0,
        ),
        reverse=True,
    )
    top_contests = all_targets[:MAX_ACTIVE_CONTESTS]

    repos_audited, verified_findings = load_existing_audit_records()
    runtime_sec = round(time.monotonic() - started, 2)

    payload = {
        "engine": "bug-hunter",
        "updated_utc": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "runtime_sec": runtime_sec,
        "scopes_scanned": scopes_scanned,
        "total_zero_kyc_targets": len(all_targets),
        "sources_status": sources_status,
        "repos_audited": repos_audited,
        "verified_findings": verified_findings,
        "active_contests": top_contests,
    }

    RESULTS_PATH.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    top_str = (
        f"{top_contests[0]['name']} ({top_contests[0]['source']}, {top_contests[0]['payout']})"
        if top_contests
        else "None"
    )
    print(
        f"[bug-hunter] scopes_scanned={scopes_scanned} zero_kyc={len(all_targets)} "
        f"runtime={runtime_sec}s | top={top_str}"
    )
    return 0 if any(v.startswith("OK") for v in sources_status.values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
