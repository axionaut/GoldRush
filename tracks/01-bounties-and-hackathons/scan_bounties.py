#!/usr/bin/env python3
"""Scan verified payout sources on GitHub for open, unassigned bounty issues."""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

SEARCH_QUERIES: list[tuple[str, str]] = [
    ('"algora.io/bounties" is:issue is:open no:assignee', "Algora"),
    ('"/bounty $" is:issue is:open no:assignee', "Algora"),
    ('"opire.dev" is:issue is:open no:assignee', "Opire"),
    ('"lightningbounties" is:issue is:open no:assignee', "Lightning"),
    ('is:issue is:open no:assignee label:"💎 Bounty"', "GitHub Bounty"),
]

API_URL = "https://api.github.com/search/issues"
BASE_DIR = Path(__file__).resolve().parent
MD_OUTPUT_PATH = BASE_DIR / "LIVE_BOUNTIES.md"
JSON_OUTPUT_PATH = BASE_DIR / "live_bounties.json"
QUERY_DELAY_SECONDS = 1.2
MAX_COMMENT_ENRICH = 20

# Synthetic, benchmark, evaluation, mirror, and bot-trap repos/patterns to exclude.
SPAM_REPO_SUBSTRINGS = (
    "bot-trap",
    "bounty-trap",
    "bounty-plaza",
    "bounty-bot",
    "livefire",
    "e2e-verify",
    "benchmark",
    "test-bounty",
    "demo-bounty",
    "unsafelabs/bounty-hunters",
    "bounty-hunters",
    "honeypot",
    "synthetic-bounty",
    "fake-bounty",
    "bounty-sandbox",
    "bounty-eval",
    "swe-bench",
    "jarvis-patches",
    "securebananalabs/bug-bounty",
    "wholetroutmedia/",
    "conformance-relay",
    "conformance-quarantine",
    "limitlessprojects/go-hybrid",
    "lennybolt/readme.md",
    "lb-founders/hello-world",
    "ikalus1988/misakanet",
    "algora-io/algora",
    "gitcoinco/gitcoin_co_30",
    "bountysource/core",
    "lightningbounties-dev/docs-private",
    "lightning-bounties/docs",
    "sutt/docs",
    "itzebe/blackheart-public",
    "kaelen-phoenix/zero",
    "appmeee/clawfreelance",
)

SPAM_LABEL_SUBSTRINGS = (
    "bot-tier",
    "ai-patch-ran",
    "rewarded",
    "claimed",
    "bounty-waiting",
    "bounty-watch",
)

TRAP_TEXT_PATTERNS = (
    "automated ci regression mirror notice",
    "automated ci conformance runner issue",
    "manual pull requests from human engineers are not reviewed",
    "[bot-trap]",
    "[wildcard]",
)

# Explicit bounty-command or bot-banner patterns for high-precision reward extraction.
DIRECT_BOUNTY_PATTERNS = [
    re.compile(r"(?:^|\s)/bounty\s+\$?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?\b", re.IGNORECASE),
    re.compile(r"##\s*💎\s*\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?\s*bounty\b", re.IGNORECASE),
    re.compile(r"(?:💰\s*)?(?:bounty|reward|prize|escrowed?)\s*[:\-]\s*\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?\b", re.IGNORECASE),
    re.compile(r"\[\s*(?:bounty|escrowed)\s*\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?(?:\s*usdc?)?\s*\]", re.IGNORECASE),
    re.compile(r"a\s+bounty\s+of\s*\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?\b", re.IGNORECASE),
]

REWARD_PATTERNS = [
    re.compile(r"\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?\b"),
    re.compile(r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)([kK])?\s?(?:USD|USDC|USDT)\b", re.IGNORECASE),
    re.compile(r"(\d+(?:\.\d+)?)\s?BTC\b", re.IGNORECASE),
    re.compile(r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)([kK])?\s?sats?\b", re.IGNORECASE),
]

BOUNTY_SIGNAL_RE = re.compile(
    r"(?:^|\s)/bounty\s+\$?\d+|"
    r"algora\.io/bounties/[a-z0-9_-]+|"
    r"algora-pbc|"
    r"console\.algora\.io|"
    r"opire\.dev|"
    r"(?:^|\s)/opire\b|"
    r"app\.lightningbounties\.com|"
    r"lightningbounties\.com/issue|"
    r"bountyhub\.dev|"
    r"##\s*💎\s*\$\d+",
    re.IGNORECASE,
)


def _github_headers(accept: str = "application/vnd.github+json") -> dict[str, str]:
    headers = {
        "Accept": accept,
        "User-Agent": "GoldRush-BountyScanner",
    }
    token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def fetch_issues(query: str, per_page: int = 50) -> tuple[list[dict], str | None, bool]:
    """Query the GitHub Search Issues API.

    Returns (items, error_note, rate_limited).
    """
    params = urllib.parse.urlencode(
        {
            "q": query,
            "sort": "updated",
            "order": "desc",
            "per_page": str(per_page),
        }
    )
    url = f"{API_URL}?{params}"
    req = urllib.request.Request(url, headers=_github_headers("application/vnd.github.text-match+json"))
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return payload.get("items", []), None, False
    except urllib.error.HTTPError as exc:
        body = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")[:300]
        except Exception:
            pass
        if exc.code in (403, 429):
            return (
                [],
                f"GitHub API rate limit/access block (HTTP {exc.code}). Stopped further queries while preserving collected results.",
                True,
            )
        return [], f"GitHub API HTTP {exc.code}: {body}", False
    except Exception as exc:
        return [], f"Request failed: {exc}", False


def get_core_remaining() -> int:
    """Return remaining GitHub core REST API quota without consuming quota."""
    req = urllib.request.Request("https://api.github.com/rate_limit", headers=_github_headers())
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            return int(payload.get("resources", {}).get("core", {}).get("remaining", 0))
    except Exception:
        return 0


def fetch_issue_comments(comments_url: str, per_page: int = 10) -> tuple[list[dict], bool]:
    """Fetch first page of issue comments to detect bot payout banners."""
    if not comments_url:
        return [], False
    sep = "&" if "?" in comments_url else "?"
    url = f"{comments_url}{sep}per_page={per_page}"
    req = urllib.request.Request(url, headers=_github_headers())
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data if isinstance(data, list) else [], False
    except urllib.error.HTTPError as exc:
        if exc.code in (403, 429):
            return [], True
        return [], False
    except Exception:
        return [], False


def repo_from_url(html_url: str) -> str:
    """Extract 'owner/repo' from a GitHub issue html_url."""
    parts = urllib.parse.urlparse(html_url).path.strip("/").split("/")
    if len(parts) >= 2:
        return f"{parts[0]}/{parts[1]}"
    return "unknown"


def is_spam_or_trap(repo: str, title: str, body: str, labels: list[str]) -> bool:
    """Return True if the issue comes from a bot-trap, benchmark, mirror, or already-awarded repo."""
    repo_lower = repo.lower()
    if any(pattern in repo_lower for pattern in SPAM_REPO_SUBSTRINGS):
        return True
    labels_lower = " ".join(labels).lower()
    if any(pattern in labels_lower for pattern in SPAM_LABEL_SUBSTRINGS):
        return True
    combined_lower = f"{title}\n{body[:1500]}".lower()
    if any(marker in combined_lower for marker in TRAP_TEXT_PATTERNS):
        return True
    return False


def has_verified_bounty_signal(item: dict, labels: list[str], extra_text: str = "") -> bool:
    """Ensure issues from fuzzy searches actually carry a real bounty signal."""
    labels_lower = " ".join(labels).lower()
    if "bounty" in labels_lower or "💎" in labels_lower:
        return True
    title = item.get("title") or ""
    if re.search(r"\[.*bounty.*\]|^bounty\b|💎", title, re.IGNORECASE):
        return True
    body = (item.get("body") or "")[:4000]
    match_fragments = "\n".join(tm.get("fragment", "") for tm in item.get("text_matches", []))
    combined = f"{title}\n{body}\n{match_fragments}\n{extra_text}"
    return bool(BOUNTY_SIGNAL_RE.search(combined))


def detect_source(item: dict, labels: list[str], extra_text: str = "") -> str:
    """Tag an issue with its verified payout source."""
    title = item.get("title") or ""
    body = (item.get("body") or "")[:4000]
    labels_text = " ".join(labels)
    match_fragments = "\n".join(tm.get("fragment", "") for tm in item.get("text_matches", []))
    combined = f"{title}\n{labels_text}\n{body}\n{match_fragments}\n{extra_text}".lower()

    if (
        "algora.io" in combined
        or "algora-pbc" in combined
        or re.search(r"(?:^|\s)/bounty\s+\$?\d+", combined)
        or "algora" in labels_text.lower()
    ):
        return "Algora"
    if "opire.dev" in combined or re.search(r"(?:^|\s)/opire\b", combined) or "opire" in labels_text.lower():
        return "Opire"
    if "lightningbounties" in combined or "lightning bounties" in combined:
        return "Lightning"
    return "GitHub Bounty"


def _parse_number(raw_num: str, has_k: bool) -> float | None:
    try:
        val = float(raw_num.replace(",", ""))
    except ValueError:
        return None
    if has_k:
        val *= 1000.0
    return val if val > 0 else None


def _match_patterns(text: str, patterns: list[re.Pattern[str]], default_usd_only: bool = False) -> tuple[str, float] | None:
    for pat_idx, pat in enumerate(patterns):
        match = pat.search(text)
        if not match:
            continue
        has_k = bool(match.lastindex and match.lastindex >= 2 and match.group(2))
        val = _parse_number(match.group(1), has_k)
        if val is None:
            continue
        if not default_usd_only and pat_idx == 2:  # BTC
            return f"{val:g} BTC", val * 100000.0
        if not default_usd_only and pat_idx == 3:  # sats
            return f"{int(val):,} sats", val * 0.001
        return f"${val:,.0f}" if val.is_integer() else f"${val:,.2f}", val
    return None


def extract_reward(item: dict, labels: list[str], extra_text: str = "") -> tuple[str, float]:
    """Extract a human-readable reward string and numeric USD-equivalent sort score."""
    labels_text = " ".join(labels)
    title = item.get("title") or ""
    body = (item.get("body") or "")[:3000]
    match_fragments = "\n".join(tm.get("fragment", "") for tm in item.get("text_matches", []))
    combined_detail = f"{body}\n{match_fragments}\n{extra_text}"

    # 1. Explicit bounty commands / bot banners anywhere (highest accuracy)
    for text in (title, labels_text, combined_detail):
        if not text:
            continue
        parsed = _match_patterns(text, DIRECT_BOUNTY_PATTERNS, default_usd_only=True)
        if parsed is not None:
            return parsed

    # 2. General currency patterns in title or labels
    for text in (title, labels_text):
        if not text:
            continue
        parsed = _match_patterns(text, REWARD_PATTERNS)
        if parsed is not None:
            return parsed

    # 3. General currency patterns in bounty-relevant lines of body/comments
    bounty_lines = "\n".join(
        line
        for line in combined_detail.splitlines()
        if re.search(r"(?:/bounty|bounty|reward|prize|algora|opire|lightning|bountyhub|escrow)", line, re.IGNORECASE)
        and not re.search(r"\b(?:e\.g\.|for example|such as|example:)\b", line, re.IGNORECASE)
    )
    if bounty_lines:
        parsed = _match_patterns(bounty_lines, REWARD_PATTERNS)
        if parsed is not None:
            return parsed

    return "Unspecified", 0.0


def clean_md(text: str, max_len: int = 85) -> str:
    """Sanitize text for safe single-line Markdown table cells."""
    cleaned = re.sub(r"\s+", " ", text).strip().replace("|", "\\|")
    if len(cleaned) > max_len:
        return cleaned[: max_len - 3].rstrip() + "..."
    return cleaned


def main() -> int:
    seen_urls: set[str] = set()
    candidates: list[dict] = []
    errors: list[str] = []
    filtered_count = 0

    for idx, (query, _default_source) in enumerate(SEARCH_QUERIES):
        if idx > 0:
            time.sleep(QUERY_DELAY_SECONDS)

        items, err, rate_limited = fetch_issues(query)
        if err:
            errors.append(f"- Query `{query}`: {err}")
            if rate_limited:
                break
            continue

        for item in items:
            if "pull_request" in item or item.get("state") != "open":
                continue
            url = item.get("html_url", "")
            if not url or url in seen_urls:
                continue

            repo = repo_from_url(url)
            title = item.get("title") or "Untitled"
            body = item.get("body") or ""
            labels = [lbl.get("name", "") for lbl in item.get("labels", []) if lbl.get("name")]

            if is_spam_or_trap(repo, title, body, labels):
                filtered_count += 1
                continue

            seen_urls.add(url)
            candidates.append(item)

    # Enrich candidate issues whose reward isn't yet clear from title/body/text_matches.
    # Prioritize 💎 Bounty labeled issues first so Algora bot banners are captured within quota.
    candidates.sort(
        key=lambda it: (
            any("💎" in (lbl.get("name") or "") for lbl in it.get("labels", [])),
            it.get("updated_at") or "",
        ),
        reverse=True,
    )
    comment_fetches = 0
    core_remaining = get_core_remaining()
    comments_rate_limited = core_remaining < 3
    has_token = bool(os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN"))
    enrich_cap = min(50 if has_token else MAX_COMMENT_ENRICH, max(0, core_remaining - 2))

    collected: list[dict] = []
    for item in candidates:
        url = item.get("html_url", "")
        repo = repo_from_url(url)
        title = item.get("title") or "Untitled"
        labels = [lbl.get("name", "") for lbl in item.get("labels", []) if lbl.get("name")]
        comments_count = int(item.get("comments") or 0)

        extra_text = ""
        prelim_reward, prelim_score = extract_reward(item, labels)
        prelim_signal = has_verified_bounty_signal(item, labels)

        # Fetch first page of comments when reward is missing or signal came via comments.
        if (
            not comments_rate_limited
            and comment_fetches < enrich_cap
            and comments_count > 0
            and (prelim_score == 0.0 or not prelim_signal)
        ):
            cs, rl = fetch_issue_comments(item.get("comments_url", ""))
            comment_fetches += 1
            if rl:
                comments_rate_limited = True
                errors.append("- Comment enrichment stopped early due to GitHub API rate limit.")
            else:
                extra_text = "\n".join(
                    f"[{c.get('user', {}).get('login', '')}] {c.get('body') or ''}" for c in cs
                )
                # Skip issues already awarded in bot comments.
                if "has been awarded" in extra_text.lower() and "algora-pbc" in extra_text.lower():
                    filtered_count += 1
                    continue

        if not has_verified_bounty_signal(item, labels, extra_text):
            filtered_count += 1
            continue

        source = detect_source(item, labels, extra_text)
        reward_str, score = extract_reward(item, labels, extra_text)

        collected.append(
            {
                "repo": repo,
                "title": title,
                "source": source,
                "reward": reward_str,
                "score": score,
                "labels": labels,
                "updated": (item.get("updated_at") or "")[:10],
                "url": url,
                "comments": comments_count,
            }
        )

    collected.sort(key=lambda row: (row["score"], row["updated"]), reverse=True)
    now_dt = dt.datetime.now(dt.timezone.utc)
    now_utc_display = now_dt.strftime("%Y-%m-%d %H:%M UTC")
    now_utc_iso = now_dt.strftime("%Y-%m-%dT%H:%M:%SZ")

    lines = [
        "# Live Open GitHub Bounties",
        "",
        f"*Last scanned: {now_utc_display} | Verified open unassigned issues: {len(collected)} | Spam/non-bounty filtered: {filtered_count}*",
        "",
    ]

    if errors:
        lines.append("> **Scanner Notes:**")
        lines.extend(f"> {e}" for e in errors)
        lines.append("")

    if collected:
        lines.extend(
            [
                "| # | Repo | Issue Title | Source | Est. Reward | Labels | Updated | Link |",
                "|---|---|---|---|---|---|---|---|",
            ]
        )
        for idx, row in enumerate(collected, start=1):
            labels_str = ", ".join(row["labels"][:4]) or "—"
            lines.append(
                f"| {idx} | `{clean_md(row['repo'], 35)}` | {clean_md(row['title'], 70)} | "
                f"{row['source']} | **{row['reward']}** | {clean_md(labels_str, 40)} | "
                f"{row['updated']} | [Open Issue]({row['url']}) |"
            )
    else:
        lines.append(
            "No live issues returned right now. Check the scanner notes above or browse "
            "[Algora](https://algora.io), [Lightning Bounties](https://lightningbounties.com), "
            "and [Opire](https://opire.dev) directly."
        )

    lines.append("")
    MD_OUTPUT_PATH.write_text("\n".join(lines), encoding="utf-8")

    json_payload = {
        "scanned_at": now_utc_iso,
        "count": len(collected),
        "items": collected,
    }
    JSON_OUTPUT_PATH.write_text(json.dumps(json_payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    print(
        f"Wrote {len(collected)} verified open bounty issues (filtered {filtered_count} spam/non-bounty) "
        f"to {MD_OUTPUT_PATH} and {JSON_OUTPUT_PATH}"
    )
    if errors:
        print("Warnings encountered:", file=sys.stderr)
        for e in errors:
            print(e, file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
