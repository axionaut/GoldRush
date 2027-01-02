#!/usr/bin/env python3
"""GoldRush QA & System Integrity pre-push audit gate (Python 3 stdlib only)."""

from __future__ import annotations

import argparse
import ast
from datetime import datetime, timedelta, timezone
import json
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent


def load_run_all_engines() -> list[str]:
    run_all_path = ROOT_DIR / "engines" / "run_all.py"
    tree = ast.parse(run_all_path.read_text(encoding="utf-8"), filename=str(run_all_path))
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id == "ENGINES" and isinstance(node.value, ast.List):
                    engines: list[str] = []
                    for elt in node.value.elts:
                        if isinstance(elt, ast.Tuple) and len(elt.elts) >= 1:
                            first = elt.elts[0]
                            if isinstance(first, ast.Constant) and isinstance(first.value, str):
                                engines.append(first.value)
                    return engines
    raise RuntimeError("Could not parse ENGINES list from engines/run_all.py")


def check_ui_and_dom(engines: list[str]) -> list[str]:
    errors: list[str] = []
    index_path = ROOT_DIR / "index.html"
    dash_path = ROOT_DIR / "dashboard.html"
    if not index_path.exists():
        return ["Missing index.html"]
    if not dash_path.exists():
        return ["Missing dashboard.html (Live Ops & Treasury Dashboard)"]

    index_html = index_path.read_text(encoding="utf-8")
    html = dash_path.read_text(encoding="utf-8")

    # 0. Public storefront index.html sanity (links all 6 free tools, NEVER links private dashboard.html)
    for req_link in (
        "tools/prompt-injection-checker.html",
        "tools/token-receipt.html",
        "tools/shorts-thumbnail-checker.html",
        "tools/evm-approval-decoder.html",
        "tools/llms-txt-validator.html",
        "tools/vibe-audit.html",
    ):
        if req_link not in index_html:
            errors.append(f"index.html missing required storefront link '{req_link}'")
    if "dashboard.html" in index_html:
        errors.append("index.html leaks link to private internal dashboard.html")

    # 1. Engine parity on dashboard.html: every engine in run_all.py is fetched & displayed
    expected_count = len(engines)
    for name in engines:
        expected_json = f"engines/{name}/RESULTS.json"
        if expected_json not in html:
            errors.append(f"dashboard.html does not fetch {expected_json} (engine '{name}' missing from UI)")

    for i in range(1, expected_count + 1):
        if f"Engine {i} " not in html and f"Engine {i}&" not in html and f"Engine {i}\u00b7" not in html and f"Engine {i} ·" not in html:
            errors.append(f"dashboard.html missing section heading for Engine {i} (expected {expected_count} engines)")

    for match in re.finditer(r"\b(\d+)/(\d+)\b", html):
        lhs, rhs = int(match.group(1)), int(match.group(2))
        if rhs in (5, 6, 7, expected_count) and (lhs != expected_count or rhs != expected_count):
            # Only guard the Live Engines telemetry label area
            snippet = html[max(0, match.start() - 40) : min(len(html), match.end() + 40)]
            if "Live" in snippet or "Scopes" in snippet or "valEngines" in snippet:
                errors.append(f"Engine count mismatch '{match.group(0)}' in dashboard.html; expected {expected_count}/{expected_count}")

    # 2. DOM ID integrity on BOTH index.html and dashboard.html
    for fname, content in (("index.html", index_html), ("dashboard.html", html)):
        js_ids = set(re.findall(r'document\.getElementById\(\s*["\']([^"\']+)["\']\s*\)', content))
        html_ids = set(re.findall(r'\bid\s*=\s*["\']([^"\']+)["\']', content))
        missing_ids = sorted(js_ids - html_ids)
        for mid in missing_ids:
            errors.append(f"{fname}: JS references getElementById('{mid}') missing from HTML DOM")

    # 3. Zero fake-money / internal-doc leak checks on BOTH index.html and dashboard.html
    forbidden_patterns = [
        ("Paper Portfolio", re.IGNORECASE),
        ("paperPositions", 0),
        ("valPaper", 0),
        ("paper-positions", 0),
        ("LAUNCH_KIT", 0),
        ("DISTRIBUTION_QUEUE", 0),
        ("CHARTER.md", 0),
        ("LESSONS.json", 0),
        ("EXPERIMENTS.json", 0),
    ]
    for fname, content in (("index.html", index_html), ("dashboard.html", html)):
        for pat, flags in forbidden_patterns:
            if re.search(re.escape(pat), content, flags):
                errors.append(f"Forbidden UI leak or fake-money token detected in {fname}: '{pat}'")

    return errors


def check_json_files(engines: list[str]) -> list[str]:
    errors: list[str] = []
    json_targets = [
        ROOT_DIR / "treasury" / "STATUS.json",
        ROOT_DIR / "treasury" / "transactions.json",
        ROOT_DIR / "treasury" / "ledger.json",
        ROOT_DIR / "data" / "activity.json",
        ROOT_DIR / "data" / "youtube.json",
        ROOT_DIR / "company" / "LESSONS.json",
        ROOT_DIR / "company" / "EXPERIMENTS.json",
    ] + [ROOT_DIR / "engines" / name / "RESULTS.json" for name in engines]

    for path in json_targets:
        if not path.exists():
            errors.append(f"Missing required JSON file: {path.relative_to(ROOT_DIR)}")
            continue
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
            if not data:
                errors.append(f"Empty JSON payload in {path.relative_to(ROOT_DIR)}")
        except Exception as exc:
            errors.append(f"Invalid JSON in {path.relative_to(ROOT_DIR)}: {exc}")

    return errors


def check_git_and_tests() -> list[str]:
    errors: list[str] = []
    gitignore = ROOT_DIR / ".gitignore"
    if not gitignore.exists() or ".scratch/" not in gitignore.read_text(encoding="utf-8"):
        errors.append(".gitignore does not contain '.scratch/'")

    tracked = subprocess.run(
        ["git", "ls-files", ".scratch"],
        cwd=ROOT_DIR,
        capture_output=True,
        text=True,
        check=False,
    )
    if tracked.returncode != 0:
        errors.append(f"git ls-files failed: {tracked.stderr.strip()}")
    elif tracked.stdout.strip():
        errors.append(f"Forbidden tracked files under .scratch/: {tracked.stdout.strip()}")

    x402_test = ROOT_DIR / "engines" / "x402-api" / "test_worker.mjs"
    if x402_test.exists():
        res = subprocess.run(
            ["node", "--test", str(x402_test)],
            cwd=ROOT_DIR,
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            errors.append(f"x402 test_worker.mjs failed (exit {res.returncode}): {res.stderr.strip() or res.stdout.strip()}")
    else:
        errors.append("Missing engines/x402-api/test_worker.mjs")

    return errors


def _parse_iso_utc(raw: str | None, label: str, errors: list[str]) -> datetime | None:
    if not raw or not isinstance(raw, str):
        errors.append(f"living_docs_lint: missing ISO timestamp for {label}")
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError as exc:
        errors.append(f"living_docs_lint: invalid ISO timestamp '{raw}' for {label}: {exc}")
        return None


def living_docs_lint(max_stale_hours: float = 72.0) -> list[str]:
    """Cross-check dashboard static cards against live JSON state and flag >72h staleness."""
    errors: list[str] = []

    index_path = ROOT_DIR / "index.html"
    status_path = ROOT_DIR / "treasury" / "STATUS.json"
    yt_path = ROOT_DIR / "data" / "youtube.json"
    activity_path = ROOT_DIR / "data" / "activity.json"

    for p in (index_path, status_path, yt_path, activity_path):
        if not p.exists():
            errors.append(f"living_docs_lint: missing required file {p.relative_to(ROOT_DIR)}")
    if errors:
        return errors

    html = index_path.read_text(encoding="utf-8")
    try:
        status_data = json.loads(status_path.read_text(encoding="utf-8"))
        yt_data = json.loads(yt_path.read_text(encoding="utf-8"))
        activity_data = json.loads(activity_path.read_text(encoding="utf-8"))
    except Exception as exc:
        return [f"living_docs_lint: failed to parse JSON: {exc}"]

    articles = re.findall(r"<article\b[^>]*>.*?</article>", html, flags=re.DOTALL | re.IGNORECASE)

    # 1. Cross-check treasury/STATUS.json balance vs. x402 card in index.html
    status_usdc_raw = (
        status_data.get("onchain_base_usdc", {}).get("balance")
        if isinstance(status_data.get("onchain_base_usdc"), dict)
        else None
    )
    if status_usdc_raw is None:
        status_usdc_raw = status_data.get("totals", {}).get("usdc")
    if status_usdc_raw is None:
        errors.append("living_docs_lint: treasury/STATUS.json missing onchain_base_usdc.balance / totals.usdc")
    else:
        status_usdc = float(status_usdc_raw)
        x402_card = next((a for a in articles if "High-Ticket x402" in a or "Engine Exp 1" in a), None)
        if not x402_card:
            errors.append("living_docs_lint: could not locate x402 experiment card in index.html")
        else:
            rev_match = re.search(r"Real Rev:.*?\$([0-9]+(?:\.[0-9]+)?)\s*USDC", x402_card, flags=re.DOTALL | re.IGNORECASE)
            if not rev_match:
                errors.append("living_docs_lint: x402 card in index.html missing 'Real Rev: ... $<amount> USDC'")
            else:
                ui_usdc = float(rev_match.group(1))
                if abs(ui_usdc - status_usdc) > 1e-6:
                    errors.append(
                        f"living_docs_lint: x402 card drift — index.html shows ${ui_usdc:.3f} USDC "
                        f"but treasury/STATUS.json has ${status_usdc:.3f} USDC"
                    )

    # 2. Cross-check data/youtube.json subs/views/live/scheduled vs. Unseen Scale card in index.html
    yt_card = next((a for a in articles if "Unseen Scale" in a), None)
    if not yt_card:
        errors.append("living_docs_lint: could not locate Unseen Scale card in index.html")
    else:
        checks = [
            ("subscribers", int(yt_data.get("subscribers", -1)), r"(\d[\d,]*)\s*subs\b"),
            ("total_views", int(yt_data.get("total_views", -1)), r"(\d[\d,]*)\s*views\b"),
            ("published_count", int(yt_data.get("published_count", -1)), r"(\d[\d,]*)\s*live\b"),
            ("scheduled_count", int(yt_data.get("scheduled_count", -1)), r"(\d[\d,]*)\s*scheduled\b"),
        ]
        for field_name, expected_val, pattern in checks:
            m = re.search(pattern, yt_card, flags=re.IGNORECASE)
            if not m:
                errors.append(f"living_docs_lint: Unseen Scale card in index.html missing '{field_name}' metric ({pattern})")
                continue
            ui_val = int(m.group(1).replace(",", ""))
            if ui_val != expected_val:
                errors.append(
                    f"living_docs_lint: Unseen Scale card drift on {field_name} — "
                    f"index.html shows {ui_val} but data/youtube.json has {expected_val}"
                )

    # 3. Staleness check (>72h relative to data/youtube.json)
    yt_ts = _parse_iso_utc(yt_data.get("updated_utc"), "data/youtube.json (updated_utc)", errors)
    status_ts = _parse_iso_utc(status_data.get("generated_at"), "treasury/STATUS.json (generated_at)", errors)
    act_raw = activity_data.get("updated_at") or activity_data.get("updated_utc") if isinstance(activity_data, dict) else None
    activity_ts = _parse_iso_utc(act_raw, "data/activity.json (updated_at)", errors)

    max_delta = timedelta(hours=max_stale_hours)
    if yt_ts and status_ts and (yt_ts - status_ts) > max_delta:
        age_h = (yt_ts - status_ts).total_seconds() / 3600.0
        errors.append(
            f"living_docs_lint: treasury/STATUS.json is {age_h:.1f}h stale relative to data/youtube.json "
            f"(limit {max_stale_hours:.0f}h; STATUS={status_ts.isoformat()}, YT={yt_ts.isoformat()})"
        )
    if yt_ts and activity_ts and (yt_ts - activity_ts) > max_delta:
        age_h = (yt_ts - activity_ts).total_seconds() / 3600.0
        errors.append(
            f"living_docs_lint: data/activity.json is {age_h:.1f}h stale relative to data/youtube.json "
            f"(limit {max_stale_hours:.0f}h; ACTIVITY={activity_ts.isoformat()}, YT={yt_ts.isoformat()})"
        )

    return errors


def check_local_http(url: str) -> list[str]:
    errs: list[str] = []
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    targets = [(url, "Axionaut Lab")]
    if url.endswith("/index.html"):
        targets.append((url.replace("/index.html", "/dashboard.html"), "GoldRush Quant Terminal"))
    for target_url, marker in targets:
        req = urllib.request.Request(target_url, headers={"User-Agent": "GoldRush-QA/1.0"})
        try:
            with opener.open(req, timeout=5) as resp:
                status = getattr(resp, "status", 200)
                body = resp.read().decode("utf-8", errors="replace")
                if status != 200:
                    errs.append(f"Local preview {target_url} returned HTTP {status}")
                elif marker not in body:
                    errs.append(f"Local preview {target_url} missing expected marker '{marker}'")
        except urllib.error.URLError as exc:
            errs.append(f"Local preview {target_url} unreachable: {exc}")
    return errs


def main() -> int:
    parser = argparse.ArgumentParser(description="GoldRush QA & System Integrity Audit Gate")
    parser.add_argument("--no-http", action="store_true", help="Skip localhost HTTP check")
    parser.add_argument("--url", default="http://127.0.0.1:8788/index.html", help="Local preview URL")
    args = parser.parse_args()

    failures: list[str] = []
    engines = load_run_all_engines()
    print(f"[QA] Parsed {len(engines)} engines from engines/run_all.py: {', '.join(engines)}")

    ui_errs = check_ui_and_dom(engines)
    failures.extend(ui_errs)
    print(f"[QA] UI/DOM Parity & Leak Check: {'PASS' if not ui_errs else f'FAIL ({len(ui_errs)})'}")

    json_errs = check_json_files(engines)
    failures.extend(json_errs)
    print(f"[QA] JSON Integrity Check: {'PASS' if not json_errs else f'FAIL ({len(json_errs)})'}")

    living_errs = living_docs_lint()
    failures.extend(living_errs)
    print(f"[QA] Living-Docs & Dashboard Parity Lint: {'PASS' if not living_errs else f'FAIL ({len(living_errs)})'}")

    hygiene_errs = check_git_and_tests()
    failures.extend(hygiene_errs)
    print(f"[QA] Git Hygiene & x402 Test Suite: {'PASS' if not hygiene_errs else f'FAIL ({len(hygiene_errs)})'}")

    if not args.no_http:
        http_errs = check_local_http(args.url)
        failures.extend(http_errs)
        print(f"[QA] Local Preview HTTP Check ({args.url}): {'PASS' if not http_errs else f'FAIL ({len(http_errs)})'}")

    if failures:
        print("\n[QA FAILURES]", file=sys.stderr)
        for item in failures:
            print(f" - {item}", file=sys.stderr)
        return 1

    print("[QA] ALL CHECKS PASSED (exit 0)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
