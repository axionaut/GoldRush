#!/usr/bin/env python3
"""GoldRush QA & System Integrity pre-push audit gate (Python 3 stdlib only)."""

from __future__ import annotations

import argparse
import ast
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
    if not index_path.exists():
        return ["Missing index.html"]
    html = index_path.read_text(encoding="utf-8")

    # 1. Engine parity: every engine in run_all.py is fetched & displayed
    expected_count = len(engines)
    for name in engines:
        expected_json = f"engines/{name}/RESULTS.json"
        if expected_json not in html:
            errors.append(f"index.html does not fetch {expected_json} (engine '{name}' missing from UI)")

    for i in range(1, expected_count + 1):
        if f"Engine {i} " not in html and f"Engine {i}&" not in html and f"Engine {i}\u00b7" not in html and f"Engine {i} ·" not in html:
            errors.append(f"index.html missing section heading for Engine {i} (expected {expected_count} engines)")

    for match in re.finditer(r"\b(\d+)/(\d+)\b", html):
        lhs, rhs = int(match.group(1)), int(match.group(2))
        if rhs in (5, 6, 7, expected_count) and (lhs != expected_count or rhs != expected_count):
            # Only guard the Live Engines telemetry label area
            snippet = html[max(0, match.start() - 40) : min(len(html), match.end() + 40)]
            if "Live" in snippet or "Scopes" in snippet or "valEngines" in snippet:
                errors.append(f"Engine count mismatch '{match.group(0)}' in index.html; expected {expected_count}/{expected_count}")

    # 2. DOM ID integrity: every document.getElementById("...") exists as id="..."
    js_ids = set(re.findall(r'document\.getElementById\(\s*["\']([^"\']+)["\']\s*\)', html))
    html_ids = set(re.findall(r'\bid\s*=\s*["\']([^"\']+)["\']', html))
    missing_ids = sorted(js_ids - html_ids)
    for mid in missing_ids:
        errors.append(f"JS references getElementById('{mid}') missing from HTML DOM")

    # 3. Zero fake-money / internal-doc leak checks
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
    for pat, flags in forbidden_patterns:
        if re.search(re.escape(pat), html, flags):
            errors.append(f"Forbidden UI leak or fake-money token detected in index.html: '{pat}'")

    return errors


def check_json_files(engines: list[str]) -> list[str]:
    errors: list[str] = []
    json_targets = [
        ROOT_DIR / "treasury" / "STATUS.json",
        ROOT_DIR / "treasury" / "transactions.json",
        ROOT_DIR / "treasury" / "ledger.json",
        ROOT_DIR / "data" / "activity.json",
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


def check_local_http(url: str) -> list[str]:
    req = urllib.request.Request(url, headers={"User-Agent": "GoldRush-QA/1.0"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(req, timeout=5) as resp:
            status = getattr(resp, "status", 200)
            body = resp.read().decode("utf-8", errors="replace")
            if status != 200:
                return [f"Local preview {url} returned HTTP {status}"]
            if "GoldRush Quant Terminal" not in body:
                return [f"Local preview {url} missing expected title"]
    except urllib.error.URLError as exc:
        return [f"Local preview {url} unreachable: {exc}"]
    return []


def main() -> int:
    parser = argparse.ArgumentParser(description="GoldRush QA & System Integrity Audit Gate")
    parser.add_argument("--no-http", action="store_true", help="Skip localhost HTTP check")
    parser.add_argument("--url", default="http://localhost:8787/index.html", help="Local preview URL")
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
