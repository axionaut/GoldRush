"""Zero-token Boardroom Digest Gate for GoldRush & Unseen Scale.

Fetches on-chain USDC balances, intuition-box/Liquid-Democracy#2 Mission 11
issue comment count, and Unseen Scale YouTube telemetry concurrently, diffs
against the last saved snapshot in `.scratch/last_boardroom_digest.json`, and
prints either `STATUS: NO_DELTA` or `STATUS: DELTA_DETECTED` with exact field
diffs.
"""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import os
from pathlib import Path
import ssl
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
STATE_FILE = ROOT / ".scratch" / "last_boardroom_digest.json"
YOUTUBE_JSON = ROOT / "data" / "youtube.json"
YT_SCRIPT = ROOT / ".scratch" / "unseen-scale-3d" / "yt_automanager.py"

TREASURY_ADDR = "0x57c566173084465f10EeBcf89834D38cF42F8731"
USDC_RPCS = {
    "base_usdc": (
        "https://mainnet.base.org",
        "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    ),
    "op_usdc": (
        "https://mainnet.optimism.io",
        "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
    ),
}
MISSION11_ISSUE_REPO = "intuition-box/Liquid-Democracy"
MISSION11_ISSUE_NUM = 2
HTTP_TIMEOUT = 8


def get_github_token() -> str | None:
    """Resolve a GitHub Bearer token via env or `git credential fill` (never printed)."""
    for env_key in ("GITHUB_TOKEN", "GH_TOKEN"):
        val = os.environ.get(env_key, "").strip()
        if val:
            return val
    try:
        proc = subprocess.run(
            ["git", "credential", "fill"],
            input="protocol=https\nhost=github.com\n\n",
            capture_output=True,
            text=True,
            timeout=5,
        )
        if proc.returncode == 0:
            for line in proc.stdout.splitlines():
                if line.startswith("password="):
                    token = line.split("=", 1)[1].strip()
                    if token:
                        return token
    except (subprocess.TimeoutExpired, OSError):
        pass
    return None


def fetch_usdc_balance(rpc_url: str, token_addr: str) -> float | None:
    call_data = "0x70a08231" + TREASURY_ADDR[2:].lower().zfill(64)
    body = json.dumps(
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "eth_call",
            "params": [{"to": token_addr, "data": call_data}, "latest"],
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        rpc_url,
        data=body,
        headers={"Content-Type": "application/json", "User-Agent": "GoldRush-Digest/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        raw = payload.get("result")
        if not raw or not isinstance(raw, str):
            return None
        return round(int(raw, 16) / 1e6, 6)
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        return None


def build_ssl_context() -> ssl.SSLContext:
    """Build a verified SSL context, preferring Git's fresh CA bundle on Windows."""
    git_ca = Path("C:/Program Files/Git/mingw64/etc/ssl/certs/ca-bundle.crt")
    if git_ca.exists():
        return ssl.create_default_context(cafile=str(git_ca))
    return ssl.create_default_context()


def fetch_issue_status(
    repo: str, issue_num: int, token: str | None = None
) -> dict[str, object]:
    url = f"https://api.github.com/repos/{repo}/issues/{issue_num}"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "GoldRush-Digest/1.0",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(
            req, timeout=HTTP_TIMEOUT, context=build_ssl_context()
        ) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return {
            "state": data.get("state"),
            "comments": int(data.get("comments", 0) or 0),
        }
    except (urllib.error.URLError, TimeoutError, ValueError, OSError) as exc:
        return {"error": type(exc).__name__}


def refresh_youtube_stats() -> str:
    if not YT_SCRIPT.exists():
        return "yt_script_missing"
    try:
        proc = subprocess.run(
            [sys.executable, str(YT_SCRIPT), "stats"],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            timeout=30,
        )
        return "ok" if proc.returncode == 0 else f"exit_{proc.returncode}"
    except (subprocess.TimeoutExpired, OSError) as exc:
        return f"err_{type(exc).__name__}"


def read_youtube_summary() -> dict[str, object]:
    if not YOUTUBE_JSON.exists():
        return {}
    try:
        data = json.loads(YOUTUBE_JSON.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    keys = (
        "subscribers",
        "total_views",
        "total_likes",
        "total_comments",
        "published_count",
        "scheduled_count",
    )
    return {k: data.get(k) for k in keys}


def flatten_snapshot(snap: dict[str, object], prefix: str = "") -> dict[str, object]:
    flat: dict[str, object] = {}
    for k, v in snap.items():
        path = f"{prefix}.{k}" if prefix else str(k)
        if isinstance(v, dict):
            flat.update(flatten_snapshot(v, path))
        else:
            flat[path] = v
    return flat


def main() -> int:
    ap = argparse.ArgumentParser(description="Zero-token GoldRush & Unseen Scale Boardroom digest.")
    ap.add_argument(
        "--refresh-yt",
        action="store_true",
        help="Run yt_automanager.py stats before reading data/youtube.json",
    )
    args = ap.parse_args()

    yt_refresh_status = refresh_youtube_stats() if args.refresh_yt else "skipped"

    gh_token = get_github_token()
    balances: dict[str, float | None] = {}
    issue_status: dict[str, object] = {}

    with ThreadPoolExecutor(max_workers=4) as pool:
        bal_futures = {
            pool.submit(fetch_usdc_balance, rpc_url, token_addr): name
            for name, (rpc_url, token_addr) in USDC_RPCS.items()
        }
        issue_future = pool.submit(
            fetch_issue_status, MISSION11_ISSUE_REPO, MISSION11_ISSUE_NUM, gh_token
        )

        for fut in as_completed(bal_futures):
            name = bal_futures[fut]
            balances[name] = fut.result()
        issue_status = issue_future.result()

    # Preserve deterministic key ordering and ignore transient network errors
    # when diffing against the last known good state.
    previous: dict[str, object] = {}
    if STATE_FILE.exists():
        try:
            previous = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            previous = {}

    prev_balances = previous.get("balances", {}) if isinstance(previous.get("balances"), dict) else {}
    prev_issue = (
        previous.get("mission11_issue", {})
        if isinstance(previous.get("mission11_issue"), dict)
        else {}
    )

    merged_balances: dict[str, float | None] = {}
    for name in sorted(USDC_RPCS):
        val = balances.get(name)
        merged_balances[name] = val if val is not None else prev_balances.get(name)

    if "error" in issue_status and prev_issue:
        merged_issue = prev_issue
    else:
        merged_issue = issue_status

    snapshot: dict[str, object] = {
        "balances": merged_balances,
        "mission11_issue": merged_issue,
        "youtube": read_youtube_summary(),
    }

    errors = [f"{k}=None" for k, v in balances.items() if v is None]
    if "error" in issue_status:
        errors.append(f"mission11_issue={issue_status['error']}")

    old_flat = flatten_snapshot(previous)
    new_flat = flatten_snapshot(snapshot)
    deltas = []
    if not previous:
        deltas.append("baseline_initialized")
    else:
        for key in sorted(set(old_flat) | set(new_flat)):
            if old_flat.get(key) != new_flat.get(key):
                deltas.append(f"{key}: {old_flat.get(key)!r} -> {new_flat.get(key)!r}")

    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(snapshot, indent=2, sort_keys=True) + "\n", encoding="utf-8")

    yt = snapshot["youtube"] if isinstance(snapshot["youtube"], dict) else {}
    issue_brief = (
        f"Liquid-Democracy#{MISSION11_ISSUE_NUM}:"
        f"{merged_issue.get('state', '?')}/c{merged_issue.get('comments', '?')}"
    )
    summary = (
        f"Base=${merged_balances.get('base_usdc')} OP=${merged_balances.get('op_usdc')} | "
        f"Mission11[{issue_brief}] | "
        f"YT[subs={yt.get('subscribers')} views={yt.get('total_views')} "
        f"live={yt.get('published_count')} sched={yt.get('scheduled_count')} refresh={yt_refresh_status}]"
    )
    if errors:
        summary += f" | transient_errors={','.join(errors)}"

    if deltas:
        print("STATUS: DELTA_DETECTED")
        for d in deltas:
            print(f"DELTA: {d}")
    else:
        print("STATUS: NO_DELTA")
    print(f"SUMMARY: {summary}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
