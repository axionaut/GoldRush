#!/usr/bin/env python3
"""Build static data feed, sitemap.xml, and robots.txt for Bounty Radar.

Uses Python 3 standard library only.
Reads tracks/01-bounties-and-hackathons/live_bounties.json when available,
and falls back to querying the GitHub Search Issues API directly if missing
or empty.
"""

from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape as xml_escape

SITE_DIR = Path(__file__).resolve().parent
REPO_ROOT = SITE_DIR.parents[2]
LIVE_BOUNTIES_JSON = (
    REPO_ROOT / "tracks" / "01-bounties-and-hackathons" / "live_bounties.json"
)
CONFIG_JS_PATH = SITE_DIR / "config.js"
DATA_DIR = SITE_DIR / "data"
OUTPUT_JSON = DATA_DIR / "bounties.json"
SITEMAP_PATH = SITE_DIR / "sitemap.xml"
ROBOTS_PATH = SITE_DIR / "robots.txt"

GITHUB_SEARCH_API = "https://api.github.com/search/issues"
DEFAULT_QUERIES = [
    'is:issue is:open no:assignee label:"💎 Bounty"',
    "is:issue is:open no:assignee label:bounty",
    "is:issue is:open no:assignee (lightning OR sats OR bitcoin OR algora) label:bounty",
]

REWARD_PATTERNS = [
    re.compile(r"\$\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?", re.IGNORECASE),
    re.compile(r"(\d{1,3}(?:,\d{3})+|\d+)\s?(?:USD|USDC|USDT)\b", re.IGNORECASE),
    re.compile(r"(\d+(?:\.\d+)?)\s?BTC\b", re.IGNORECASE),
    re.compile(r"(\d{1,3}(?:,\d{3})+|\d+)\s?sats?\b", re.IGNORECASE),
]

CURATED_HACKATHONS = [
    {
        "id": "hack-codegeist-2026",
        "type": "hackathon",
        "title": "Codegeist 2026: Build with context. Ship with confidence.",
        "organizer": "Atlassian",
        "reward": "$120,000",
        "reward_usd": 120000,
        "deadline": "2026-12-22",
        "focus": "Enterprise productivity, workflow automation, context-aware AI apps",
        "platform": "Devpost",
        "categories": ["hackathons"],
        "url": "https://devpost.com",
    },
    {
        "id": "hack-qnx-global-2026",
        "type": "hackathon",
        "title": "QNX Global Hackathon",
        "organizer": "QNX",
        "reward": "$50,000",
        "reward_usd": 50000,
        "deadline": "2026-12-15",
        "focus": "IoT, embedded systems, open-ended ML & AI solutions",
        "platform": "Devpost",
        "categories": ["hackathons"],
        "url": "https://devpost.com",
    },
    {
        "id": "hack-twilio-voice-ai-2027",
        "type": "hackathon",
        "title": "Twilio Voice AI Hackathon",
        "organizer": "Twilio",
        "reward": "$30,000 cash",
        "reward_usd": 30000,
        "deadline": "2027-01-25",
        "focus": "Real-time interactive Voice AI phone agents using LLMs + Twilio",
        "platform": "Devpost",
        "categories": ["hackathons"],
        "url": "https://devpost.com",
    },
    {
        "id": "hack-cloud9-jetbrains-2026",
        "type": "hackathon",
        "title": "Cloud9 x JetBrains: Sky's The Limit Hackathon 2026",
        "organizer": "Cloud9 x JetBrains",
        "reward": "$25,000",
        "reward_usd": 25000,
        "deadline": "2027-01-12",
        "focus": "AI software engineering tools, databases, gaming, ML",
        "platform": "Devpost",
        "categories": ["hackathons"],
        "url": "https://devpost.com",
    },
    {
        "id": "hack-cognizant-agentic-web-2027",
        "type": "hackathon",
        "title": "Open Agentic Web Challenge",
        "organizer": "Cognizant",
        "reward": "$10,000",
        "reward_usd": 10000,
        "deadline": "2027-01-11",
        "focus": "AI agents, machine learning, web tech & social good",
        "platform": "Devpost",
        "categories": ["hackathons"],
        "url": "https://devpost.com",
    },
]

ALGORA_KEYWORDS = ("algora", "💎 bounty", "💎")
CRYPTO_KEYWORDS = (
    "lightning",
    "sats",
    "satoshi",
    "btc",
    "bitcoin",
    "usdc",
    "usdt",
    "web3",
    "crypto",
    "solana",
    "ethereum",
    "eth",
    "defi",
    "amm",
    "dex",
    "x402",
    "utxo",
    "flash loan",
    "lnurl",
)


def resolve_site_url() -> str:
    """Resolve canonical public site URL from env or config.js."""
    env_url = os.environ.get("SITE_URL", "").strip()
    if env_url:
        return env_url.rstrip("/")

    if CONFIG_JS_PATH.exists():
        try:
            text = CONFIG_JS_PATH.read_text(encoding="utf-8")
            match = re.search(r'SITE_URL\s*:\s*["\']([^"\']+)["\']', text)
            if match:
                return match.group(1).strip().rstrip("/")
        except OSError:
            pass

    return "https://bounty-radar.pages.dev"


def extract_reward(title: str, labels: list[str], body: str = "") -> tuple[str, float]:
    """Extract a readable reward badge and numeric USD-equivalent sort score."""
    labels_text = " ".join(labels)
    for text in (title, labels_text, body[:2000]):
        for pat_idx, pat in enumerate(REWARD_PATTERNS):
            match = pat.search(text or "")
            if not match:
                continue
            raw_num = match.group(1).replace(",", "")
            try:
                val = float(raw_num)
            except ValueError:
                continue
            if val <= 0:
                continue
            if pat_idx == 2:
                return f"{val:g} BTC", round(val * 100000.0, 2)
            if pat_idx == 3:
                return f"{int(val):,} sats", round(val * 0.001, 2)
            formatted = f"${val:,.0f}" if val.is_integer() else f"${val:,.2f}"
            return formatted, round(val, 2)
    return "Unspecified", 0.0


def repo_from_url(html_url: str) -> str:
    """Extract 'owner/repo' from a GitHub issue URL."""
    parts = urllib.parse.urlparse(html_url).path.strip("/").split("/")
    if len(parts) >= 2:
        return f"{parts[0]}/{parts[1]}"
    return "unknown"


def normalize_labels(raw_labels: object) -> list[str]:
    """Normalize label inputs (list[str], list[dict], or comma string) into list[str]."""
    if isinstance(raw_labels, list):
        out: list[str] = []
        for item in raw_labels:
            if isinstance(item, dict):
                name = str(item.get("name", "")).strip()
            else:
                name = str(item).strip()
            if name and name != "—":
                out.append(name)
        return out
    if isinstance(raw_labels, str):
        parts = [p.strip() for p in raw_labels.split(",") if p.strip() and p.strip() != "—"]
        return parts
    return []


def classify_bounty(
    title: str,
    repo: str,
    labels: list[str],
    reward: str,
    url: str,
    upstream_source: str = "",
) -> tuple[list[str], str]:
    """Assign filter categories and primary platform label for a GitHub bounty."""
    haystack = " ".join([title, repo, " ".join(labels), reward, url, upstream_source]).lower()
    categories = ["github"]
    platform = upstream_source.strip() or "GitHub Bounties"

    is_algora = any(kw in haystack for kw in ALGORA_KEYWORDS)
    is_crypto = any(kw in haystack for kw in CRYPTO_KEYWORDS)

    if is_algora:
        categories.append("algora")
        platform = "Algora"
    if is_crypto:
        categories.append("crypto")
        if not is_algora and platform == "GitHub Bounties":
            platform = "Lightning / Crypto"

    return categories, platform


def normalize_bounty_item(raw: dict, source: str) -> dict | None:
    """Normalize a bounty record from live_bounties.json or GitHub Search API."""
    if not isinstance(raw, dict):
        return None
    if "pull_request" in raw:
        return None
    if raw.get("state") and raw.get("state") != "open":
        return None

    url = str(raw.get("url") or raw.get("html_url") or "").strip()
    if not url:
        return None

    title = str(raw.get("title") or "Untitled").strip()
    repo = str(raw.get("repo") or "").strip() or repo_from_url(url)
    labels = normalize_labels(raw.get("labels"))
    body = str(raw.get("body") or "")

    raw_reward = str(raw.get("reward") or "").strip()
    raw_score = raw.get("reward_usd", raw.get("score"))
    score = 0.0
    if isinstance(raw_score, (int, float)):
        score = float(raw_score)

    if not raw_reward or raw_reward.lower() == "unspecified" or score <= 0:
        extracted_reward, extracted_score = extract_reward(title, labels, body)
        if not raw_reward or raw_reward.lower() == "unspecified":
            raw_reward = extracted_reward
        if score <= 0:
            score = extracted_score

    if not raw_reward:
        raw_reward = "Unspecified"

    updated = str(raw.get("updated") or raw.get("updated_at") or "")[:10]
    upstream_source = str(raw.get("source") or "")
    categories, platform = classify_bounty(
        title, repo, labels, raw_reward, url, upstream_source
    )

    # Allow explicit upstream platform/category hints without losing defaults
    upstream_cat = str(raw.get("category") or "").strip().lower()
    if upstream_cat in ("algora", "crypto") and upstream_cat not in categories:
        categories.append(upstream_cat)

    item_id = hashlib.sha1(url.encode("utf-8")).hexdigest()[:12]
    return {
        "id": f"bounty-{item_id}",
        "type": "bounty",
        "repo": repo,
        "title": title,
        "reward": raw_reward,
        "reward_usd": round(score, 2),
        "labels": labels[:6],
        "categories": categories,
        "platform": platform,
        "updated": updated,
        "url": url,
        "source": source,
    }


def load_from_live_json() -> list[dict]:
    """Load bounties from tracks/01-bounties-and-hackathons/live_bounties.json if present."""
    if not LIVE_BOUNTIES_JSON.exists():
        return []

    try:
        payload = json.loads(LIVE_BOUNTIES_JSON.read_text(encoding="utf-8"))
    except Exception as exc:
        print(f"Warning: failed to read {LIVE_BOUNTIES_JSON}: {exc}", file=sys.stderr)
        return []

    if isinstance(payload, list):
        raw_items = payload
    elif isinstance(payload, dict):
        raw_items = (
            payload.get("bounties")
            or payload.get("items")
            or payload.get("issues")
            or []
        )
    else:
        raw_items = []

    seen: set[str] = set()
    normalized: list[dict] = []
    for item in raw_items:
        norm = normalize_bounty_item(item, source="live_bounties.json")
        if norm and norm["url"] not in seen:
            seen.add(norm["url"])
            normalized.append(norm)
    return normalized


def fetch_github_query(query: str, per_page: int = 30) -> tuple[list[dict], str | None]:
    """Query GitHub Search Issues API directly."""
    params = urllib.parse.urlencode(
        {
            "q": query,
            "sort": "updated",
            "order": "desc",
            "per_page": str(per_page),
        }
    )
    url = f"{GITHUB_SEARCH_API}?{params}"
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "GoldRush-BountyRadar-SiteBuilder",
    }
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return payload.get("items", []), None
    except urllib.error.HTTPError as exc:
        return [], f"HTTP {exc.code}"
    except Exception as exc:
        return [], str(exc)


def fetch_from_github_fallback() -> tuple[list[dict], list[str]]:
    """Fallback GitHub Search API scan when live_bounties.json is missing or empty."""
    seen: set[str] = set()
    collected: list[dict] = []
    errors: list[str] = []

    for query in DEFAULT_QUERIES:
        items, err = fetch_github_query(query)
        if err:
            errors.append(f"{query}: {err}")
            continue
        for item in items:
            norm = normalize_bounty_item(item, source="github_api")
            if norm and norm["url"] not in seen:
                seen.add(norm["url"])
                collected.append(norm)

    return collected, errors


def build_sitemap(site_url: str, today_iso: str) -> str:
    """Generate XML sitemap for the Bounty Radar site."""
    urls = [
        (f"{site_url}/", "1.0", "hourly"),
        (f"{site_url}/?filter=hackathons", "0.9", "daily"),
        (f"{site_url}/?filter=algora", "0.9", "hourly"),
        (f"{site_url}/?filter=crypto", "0.9", "hourly"),
        (f"{site_url}/?filter=github", "0.9", "hourly"),
        (f"{site_url}/data/bounties.json", "0.6", "hourly"),
    ]
    rows = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for loc, priority, changefreq in urls:
        rows.extend(
            [
                "  <url>",
                f"    <loc>{xml_escape(loc)}</loc>",
                f"    <lastmod>{today_iso}</lastmod>",
                f"    <changefreq>{changefreq}</changefreq>",
                f"    <priority>{priority}</priority>",
                "  </url>",
            ]
        )
    rows.append("</urlset>")
    rows.append("")
    return "\n".join(rows)


def build_robots(site_url: str) -> str:
    """Generate robots.txt pointing crawlers to sitemap.xml."""
    return "\n".join(
        [
            "User-agent: *",
            "Allow: /",
            "",
            f"Sitemap: {site_url}/sitemap.xml",
            "",
        ]
    )


def main() -> int:
    bounties = load_from_live_json()
    source_used = "live_bounties.json"
    fallback_errors: list[str] = []

    if not bounties:
        source_used = "github_api_fallback"
        bounties, fallback_errors = fetch_from_github_fallback()

    bounties.sort(key=lambda row: (row["reward_usd"], row["updated"]), reverse=True)

    now = dt.datetime.now(dt.timezone.utc)
    updated_at_iso = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    updated_at_display = now.strftime("%Y-%m-%d %H:%M UTC")
    today_iso = now.strftime("%Y-%m-%d")

    hackathon_pool_usd = sum(h["reward_usd"] for h in CURATED_HACKATHONS)
    bounty_pool_usd = round(
        sum(b["reward_usd"] for b in bounties if b["reward_usd"] > 0), 2
    )
    total_pool_usd = round(hackathon_pool_usd + bounty_pool_usd, 2)

    algora_count = sum(1 for b in bounties if "algora" in b["categories"])
    crypto_count = sum(1 for b in bounties if "crypto" in b["categories"])

    payload = {
        "updated_at": updated_at_iso,
        "updated_at_display": updated_at_display,
        "source": source_used,
        "stats": {
            "total_active_prize_pool_usd": total_pool_usd,
            "hackathon_pool_usd": hackathon_pool_usd,
            "bounty_pool_usd": bounty_pool_usd,
            "live_bounties_count": len(bounties),
            "hackathons_count": len(CURATED_HACKATHONS),
            "algora_count": algora_count,
            "crypto_count": crypto_count,
            "github_count": len(bounties),
        },
        "hackathons": CURATED_HACKATHONS,
        "bounties": bounties,
    }

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_JSON.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")

    site_url = resolve_site_url()
    SITEMAP_PATH.write_text(build_sitemap(site_url, today_iso), encoding="utf-8")
    ROBOTS_PATH.write_text(build_robots(site_url), encoding="utf-8")

    print(
        f"Built Bounty Radar feed ({source_used}): "
        f"{len(CURATED_HACKATHONS)} hackathons (${hackathon_pool_usd:,}), "
        f"{len(bounties)} live bounties (${bounty_pool_usd:,.2f}) -> {OUTPUT_JSON}"
    )
    if fallback_errors:
        print(f"Fallback API notes: {'; '.join(fallback_errors)}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
