#!/usr/bin/env python3
"""Sync central payout rails from treasury/vault.config.json into track config.js files.

Uses Python 3 standard library only.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

TREASURY_DIR = Path(__file__).resolve().parent
REPO_ROOT = TREASURY_DIR.parent
VAULT_CONFIG_PATH = TREASURY_DIR / "vault.config.json"


def load_vault_config(path: Path) -> dict[str, Any]:
    """Load vault.config.json."""
    if not path.exists():
        raise FileNotFoundError(f"Vault config not found: {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def build_track_mappings(vault: dict[str, Any]) -> list[tuple[Path, dict[str, str]]]:
    """Build per-track zero-KYC payout key mappings from vault.config.json."""
    site_urls = vault.get("site_urls", {}) if isinstance(vault.get("site_urls"), dict) else {}

    common = {
        "BTC_ADDRESS": vault.get("btc_address"),
        "btcAddress": vault.get("btc_address"),
        "LIGHTNING_ADDRESS": vault.get("lightning_address"),
        "lightningAddress": vault.get("lightning_address"),
        "BTCPAY_OR_LNBITS_URL": vault.get("btcpay_or_lnbits_url"),
        "btcpayOrLnbitsUrl": vault.get("btcpay_or_lnbits_url"),
        "USDC_ADDRESS": vault.get("usdc_address"),
        "usdcAddress": vault.get("usdc_address"),
    }

    specs = [
        (
            REPO_ROOT / "tracks" / "02-slop-index" / "config.js",
            {
                **common,
                "SITE_URL": site_urls.get("slop_index"),
            },
        ),
        (
            REPO_ROOT / "tracks" / "03-micro-tools" / "repo-launch-kit" / "config.js",
            {
                **common,
                "SITE_URL": site_urls.get("repo_launch_kit"),
                "siteUrl": site_urls.get("repo_launch_kit"),
            },
        ),
        (
            REPO_ROOT / "tracks" / "03-micro-tools" / "scope-shield" / "config.js",
            {
                **common,
                "SITE_URL": site_urls.get("scope_shield"),
                "siteUrl": site_urls.get("scope_shield"),
            },
        ),
        (
            REPO_ROOT / "tracks" / "04-programmatic-assets" / "bounty-radar-site" / "config.js",
            {
                **common,
                "SPONSOR_BTC_ADDRESS": vault.get("btc_address"),
                "SPONSOR_LIGHTNING_ADDRESS": vault.get("lightning_address"),
                "SPONSOR_LIGHTNING_URL": vault.get("btcpay_or_lnbits_url"),
                "SITE_URL": site_urls.get("bounty_radar"),
            },
        ),
        (
            REPO_ROOT / "tracks" / "05-402gate" / "config.js",
            {
                **common,
                "SITE_URL": site_urls.get("gate_402"),
            },
        ),
        (
            REPO_ROOT / "tracks" / "06-telemetry-audit" / "config.js",
            {
                **common,
                "SITE_URL": site_urls.get("telemetry_audit"),
            },
        ),
    ]

    cleaned: list[tuple[Path, dict[str, str]]] = []
    for path, mapping in specs:
        filtered = {
            k: str(v) for k, v in mapping.items() if isinstance(v, str) and v != ""
        }
        cleaned.append((path, filtered))
    return cleaned


def _escape_js_string(value: str, quote: str) -> str:
    """Escape backslashes and matching quotes for safe JS string literal replacement."""
    escaped = value.replace("\\", "\\\\")
    if quote == '"':
        escaped = escaped.replace('"', '\\"')
    elif quote == "'":
        escaped = escaped.replace("'", "\\'")
    return escaped


def update_js_key(content: str, key: str, new_value: str) -> tuple[str, list[tuple[str, str]]]:
    """Update string literal values for a JS property/const key without altering formatting.

    Supports patterns like:
      KEY: "value",
      "KEY": 'value',
    Returns (updated_content, list of (old_value, new_value) changes).
    """
    pattern = re.compile(
        rf'^([ \t]*(?:["\']?){re.escape(key)}(?:["\']?)\s*:\s*)(["\'])((?:\\.|(?!\2).)*)\2',
        re.MULTILINE,
    )
    changes: list[tuple[str, str]] = []

    def _replacer(match: re.Match[str]) -> str:
        prefix, quote, old_val = match.group(1), match.group(2), match.group(3)
        escaped_new = _escape_js_string(new_value, quote)
        if old_val != escaped_new:
            changes.append((old_val, new_value))
        return f"{prefix}{quote}{escaped_new}{quote}"

    updated = pattern.sub(_replacer, content)
    return updated, changes


def sync_rails(dry_run: bool = False) -> int:
    """Inspect all target track config.js files and sync payout keys."""
    vault = load_vault_config(VAULT_CONFIG_PATH)
    targets = build_track_mappings(vault)

    mode_label = "DRY-RUN" if dry_run else "SYNC"
    print(f"GoldRush Rail Sync [{mode_label}]")
    print(f"Source: {VAULT_CONFIG_PATH}")
    print("=" * 60)

    total_files_checked = 0
    total_files_skipped = 0
    total_keys_changed = 0

    for config_path, key_map in targets:
        rel_path = config_path.relative_to(REPO_ROOT)
        if not config_path.exists():
            print(f"[SKIP] {rel_path} (file not found)")
            total_files_skipped += 1
            continue

        total_files_checked += 1
        original = config_path.read_text(encoding="utf-8")
        updated = original
        file_changes: list[tuple[str, str, str]] = []

        for key, target_val in key_map.items():
            updated, key_changes = update_js_key(updated, key, target_val)
            for old_val, new_val in key_changes:
                file_changes.append((key, old_val, new_val))

        if not file_changes:
            print(f"[OK] {rel_path} (no changes needed)")
            continue

        total_keys_changed += len(file_changes)
        action_tag = "WOULD UPDATE" if dry_run else "UPDATED"
        print(f"[{action_tag}] {rel_path} ({len(file_changes)} key(s)):")
        for key, old_val, new_val in file_changes:
            print(f"  - {key}: {old_val!r} -> {new_val!r}")

        if not dry_run:
            config_path.write_text(updated, encoding="utf-8")

    print("-" * 60)
    print(
        f"Summary: checked={total_files_checked}, skipped={total_files_skipped}, "
        f"keys_{'to_update' if dry_run else 'updated'}={total_keys_changed}"
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Sync central payout addresses/links from treasury/vault.config.json into track config.js files."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Preview changes without modifying any track config.js files.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return sync_rails(dry_run=args.dry_run)
    except Exception as exc:  # noqa: BLE001
        print(f"Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
