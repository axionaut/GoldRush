#!/usr/bin/env python3
"""GoldRush Idea & Inspiration Scout.

Queries live public endpoints (Hacker News Algolia + GitHub Search API),
scores signals for monetization and viral potential, deduplicates against
scout/ideas.json, saves updated scout/ideas.json, and regenerates
scout/LIVE_SIGNALS.md.

Uses Python 3 standard library only.
"""

from __future__ import annotations

import datetime as dt
import html
import json
import math
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
IDEAS_JSON_PATH = BASE_DIR / "ideas.json"
LIVE_SIGNALS_MD_PATH = BASE_DIR / "LIVE_SIGNALS.md"

REQUEST_TIMEOUT_SECONDS = 20
USER_AGENT = "GoldRush-IdeaScout/1.0 (+https://github.com/goldrush)"

ENDPOINTS: list[dict[str, str]] = [
    {
        "id": "hn_show_hn",
        "label": "HN Show HN",
        "url": "https://hn.algolia.com/api/v1/search_by_date?tags=show_hn&hitsPerPage=25",
        "kind": "hn",
    },
    {
        "id": "hn_ask_pain",
        "label": "HN Ask HN (Pain Points)",
        "url": "https://hn.algolia.com/api/v1/search_by_date?tags=ask_hn&query=wish%20there%20was&hitsPerPage=20",
        "kind": "hn",
    },
    {
        "id": "hn_micro_saas",
        "label": "HN Micro-SaaS Stories",
        "url": "https://hn.algolia.com/api/v1/search_by_date?tags=story&query=micro-saas&hitsPerPage=20",
        "kind": "hn",
    },
    {
        "id": "github_rising",
        "label": "GitHub Rising Repos",
        "url": (
            "https://api.github.com/search/repositories?"
            + urllib.parse.urlencode(
                {
                    "q": "created:>2026-11-01 stars:>50",
                    "sort": "stars",
                    "order": "desc",
                    "per_page": "25",
                }
            )
        ),
        "kind": "github",
    },
]

MONETIZATION_KEYWORDS: dict[str, int] = {
    "saas": 5,
    "micro-saas": 7,
    "api": 4,
    "cli": 3,
    "stripe": 6,
    "billing": 6,
    "invoice": 5,
    "payment": 5,
    "bitcoin": 6,
    "btc": 6,
    "lightning": 6,
    "crypto": 4,
    "revenue": 5,
    "mrr": 6,
    "pricing": 4,
    "audit": 5,
    "compliance": 5,
    "automation": 4,
    "workflow": 4,
    "agent": 4,
    "mcp": 5,
    "llm": 4,
    "ai": 3,
    "extension": 4,
    "chrome": 4,
    "shopify": 5,
    "slack": 4,
    "github": 3,
    "devops": 4,
    "analytics": 4,
    "monitor": 4,
    "scraper": 4,
    "webhook": 4,
    "proxy": 4,
    "sdk": 3,
    "b2b": 5,
    "dashboard": 3,
}

PAIN_AND_HOOK_KEYWORDS: dict[str, int] = {
    "wish there was": 8,
    "wish": 4,
    "tired of": 6,
    "looking for": 5,
    "alternative": 5,
    "broken": 4,
    "manual": 4,
    "tedious": 5,
    "expensive": 5,
    "annoying": 4,
    "pain": 4,
    "frustrating": 5,
    "generator": 4,
    "checker": 4,
    "radar": 4,
    "tracker": 4,
    "calculator": 4,
    "directory": 4,
    "benchmark": 4,
    "diff": 4,
    "roast": 5,
    "single-page": 5,
    "no signup": 6,
    "local-first": 4,
    "self-hosted": 4,
    "instant": 3,
    "browser": 3,
}

CRYPTO_OR_MICRO_KEYWORDS = (
    "bitcoin",
    "btc",
    "lightning",
    "sats",
    "crypto",
    "nostr",
    "402",
    "micropayment",
    "agent",
    "mcp",
    "api",
    "proxy",
    "cli",
)

UTM_PARAMS = {
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "ref",
}


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def parse_iso_datetime(value: str | None) -> dt.datetime | None:
    if not value:
        return None
    cleaned = value.strip()
    if cleaned.endswith("Z"):
        cleaned = cleaned[:-1] + "+00:00"
    try:
        parsed = dt.datetime.fromisoformat(cleaned)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        return parsed
    except ValueError:
        return None


def normalize_url(raw_url: str | None) -> str:
    if not raw_url:
        return ""
    try:
        parsed = urllib.parse.urlsplit(raw_url.strip())
    except ValueError:
        return raw_url.strip().lower()
    scheme = parsed.scheme.lower() or "https"
    netloc = parsed.netloc.lower()
    if netloc.startswith("www."):
        netloc = netloc[4:]
    path = parsed.path.rstrip("/") or ""
    query_pairs = [
        (k, v)
        for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
        if k.lower() not in UTM_PARAMS
    ]
    query = urllib.parse.urlencode(query_pairs)
    return urllib.parse.urlunsplit((scheme, netloc, path, query, ""))


def fetch_json(url: str, kind: str) -> tuple[dict[str, Any] | None, str | None]:
    """Fetch JSON from a public API endpoint with graceful timeout/rate-limit handling."""
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/vnd.github+json" if kind == "github" else "application/json",
    }
    if kind == "github":
        token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
        if token:
            headers["Authorization"] = f"Bearer {token}"

    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=REQUEST_TIMEOUT_SECONDS) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            data = json.loads(raw)
            if isinstance(data, dict):
                return data, None
            return None, "Unexpected non-object JSON payload"
    except urllib.error.HTTPError as exc:
        detail = ""
        try:
            body = exc.read().decode("utf-8", errors="replace")[:200]
            if body:
                detail = f" ({body.strip()})"
        except Exception:
            pass
        if exc.code in (403, 429):
            return None, f"Rate limited (HTTP {exc.code}){detail}"
        return None, f"HTTP {exc.code}{detail}"
    except urllib.error.URLError as exc:
        return None, f"Network error: {exc.reason}"
    except TimeoutError:
        return None, f"Timed out after {REQUEST_TIMEOUT_SECONDS}s"
    except json.JSONDecodeError as exc:
        return None, f"Invalid JSON response: {exc}"
    except Exception as exc:
        return None, f"Unexpected error: {exc}"


def extract_matched_keywords(text: str, vocab: dict[str, int]) -> tuple[int, list[str]]:
    lowered = text.lower()
    total = 0
    matched: list[str] = []
    for kw, weight in vocab.items():
        if " " in kw or "-" in kw:
            hit = kw in lowered
        else:
            hit = re.search(rf"\b{re.escape(kw)}\b", lowered) is not None
        if hit:
            total += weight
            matched.append(kw)
    return total, matched


def infer_rail(text: str, source_id: str) -> str:
    lowered = text.lower()
    if any(re.search(rf"\b{re.escape(k)}\b", lowered) for k in CRYPTO_OR_MICRO_KEYWORDS):
        return "BTC/Lightning + Stripe"
    if source_id == "github_rising":
        return "Stripe (API/SaaS) + Lightning"
    return "Stripe"


def score_signal(
    *,
    source_id: str,
    title: str,
    summary: str,
    points_or_stars: int,
    comments_or_forks: int,
    created_at: str | None,
) -> tuple[int, list[str], dict[str, int]]:
    """Compute a 0-100 monetization & viral potential score."""
    combined_text = f"{title} {summary}".strip()

    # 1. Engagement / velocity (max 35)
    if source_id == "github_rising":
        star_pts = min(25.0, math.log10(max(points_or_stars, 1) + 1) * 7.5)
        fork_pts = min(10.0, math.log10(max(comments_or_forks, 1) + 1) * 4.0)
        engagement = round(star_pts + fork_pts)
    else:
        pts_score = min(22.0, math.log10(max(points_or_stars, 0) + 1) * 9.0)
        cmt_score = min(13.0, math.log10(max(comments_or_forks, 0) + 1) * 6.0)
        engagement = round(pts_score + cmt_score)
    engagement = min(35, max(0, engagement))

    # 2. Monetization / commercial intent (max 30)
    raw_mon, mon_tags = extract_matched_keywords(combined_text, MONETIZATION_KEYWORDS)
    monetization = min(30, raw_mon)

    # 3. Pain-point / viral hook potential (max 20)
    raw_hook, hook_tags = extract_matched_keywords(combined_text, PAIN_AND_HOOK_KEYWORDS)
    if source_id == "hn_ask_pain":
        raw_hook += 5
    elif source_id == "hn_show_hn":
        raw_hook += 3
    hook = min(20, raw_hook)

    # 4. Recency bonus (max 15)
    recency = 5
    parsed_dt = parse_iso_datetime(created_at)
    if parsed_dt is not None:
        age_days = max(0.0, (dt.datetime.now(dt.timezone.utc) - parsed_dt).total_seconds() / 86400.0)
        if age_days <= 7:
            recency = 15
        elif age_days <= 30:
            recency = 11
        elif age_days <= 90:
            recency = 7
        else:
            recency = 3

    total = min(100, engagement + monetization + hook + recency)
    tags = list(dict.fromkeys(mon_tags[:5] + hook_tags[:4]))
    breakdown = {
        "engagement": engagement,
        "monetization": monetization,
        "hook": hook,
        "recency": recency,
    }
    return total, tags, breakdown


def parse_hn_hits(payload: dict[str, Any], endpoint: dict[str, str], now_iso: str) -> list[dict[str, Any]]:
    signals: list[dict[str, Any]] = []
    source_id = endpoint["id"]
    for hit in payload.get("hits", []):
        object_id = str(hit.get("objectID") or "").strip()
        title = html.unescape((hit.get("title") or hit.get("story_title") or "").strip())
        if not title or not object_id:
            continue
        hn_discussion_url = f"https://news.ycombinator.com/item?id={object_id}"
        target_url = (hit.get("url") or "").strip() or hn_discussion_url
        story_text = html.unescape(re.sub(r"<[^>]+>", " ", hit.get("story_text") or ""))
        story_text = re.sub(r"\s+", " ", story_text).strip()
        summary = story_text[:280] if story_text else ""

        points = int(hit.get("points") or 0)
        comments = int(hit.get("num_comments") or 0)
        created_at = hit.get("created_at")

        score, tags, breakdown = score_signal(
            source_id=source_id,
            title=title,
            summary=summary,
            points_or_stars=points,
            comments_or_forks=comments,
            created_at=created_at,
        )

        norm_target = normalize_url(target_url)
        dedupe_key = f"url:{norm_target}" if norm_target else f"hn:{object_id}"

        signals.append(
            {
                "id": f"hn-{object_id}",
                "dedupe_key": dedupe_key,
                "source": source_id,
                "source_label": endpoint["label"],
                "title": title,
                "url": target_url,
                "discussion_url": hn_discussion_url,
                "summary": summary,
                "author": hit.get("author") or "unknown",
                "metric_primary_label": "points",
                "metric_primary": points,
                "metric_secondary_label": "comments",
                "metric_secondary": comments,
                "language": None,
                "tags": tags,
                "suggested_rail": infer_rail(f"{title} {summary}", source_id),
                "score": score,
                "score_breakdown": breakdown,
                "created_at": created_at,
                "first_seen_at": now_iso,
                "last_seen_at": now_iso,
            }
        )
    return signals


def parse_github_items(payload: dict[str, Any], endpoint: dict[str, str], now_iso: str) -> list[dict[str, Any]]:
    signals: list[dict[str, Any]] = []
    source_id = endpoint["id"]
    for item in payload.get("items", []):
        full_name = (item.get("full_name") or "").strip()
        html_url = (item.get("html_url") or "").strip()
        if not full_name or not html_url:
            continue
        description = (item.get("description") or "").strip()
        topics = item.get("topics") or []
        topic_str = " ".join(str(t) for t in topics)
        summary = description[:280] if description else f"Topics: {topic_str}"[:280]
        stars = int(item.get("stargazers_count") or 0)
        forks = int(item.get("forks_count") or 0)
        created_at = item.get("created_at")

        score, tags, breakdown = score_signal(
            source_id=source_id,
            title=full_name,
            summary=f"{description} {topic_str}",
            points_or_stars=stars,
            comments_or_forks=forks,
            created_at=created_at,
        )

        norm_target = normalize_url(html_url)
        dedupe_key = f"url:{norm_target}" if norm_target else f"gh:{full_name.lower()}"
        owner = (item.get("owner") or {}).get("login") or full_name.split("/")[0]

        signals.append(
            {
                "id": f"gh-{full_name.lower().replace('/', '--')}",
                "dedupe_key": dedupe_key,
                "source": source_id,
                "source_label": endpoint["label"],
                "title": full_name,
                "url": html_url,
                "discussion_url": html_url,
                "summary": summary,
                "author": owner,
                "metric_primary_label": "stars",
                "metric_primary": stars,
                "metric_secondary_label": "forks",
                "metric_secondary": forks,
                "language": item.get("language"),
                "tags": tags,
                "suggested_rail": infer_rail(f"{full_name} {description} {topic_str}", source_id),
                "score": score,
                "score_breakdown": breakdown,
                "created_at": created_at,
                "first_seen_at": now_iso,
                "last_seen_at": now_iso,
            }
        )
    return signals


def load_existing_ideas() -> list[dict[str, Any]]:
    if not IDEAS_JSON_PATH.exists():
        return []
    try:
        raw = json.loads(IDEAS_JSON_PATH.read_text(encoding="utf-8"))
        if isinstance(raw, dict) and isinstance(raw.get("signals"), list):
            return [s for s in raw["signals"] if isinstance(s, dict)]
        if isinstance(raw, list):
            return [s for s in raw if isinstance(s, dict)]
    except (OSError, json.JSONDecodeError) as exc:
        print(f"[warn] Could not read existing {IDEAS_JSON_PATH.name}: {exc}", file=sys.stderr)
    return []


def merge_signals(existing: list[dict[str, Any]], incoming: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], int, int]:
    """Deduplicate by dedupe_key / normalized URL / id, updating live metrics."""
    by_key: dict[str, dict[str, Any]] = {}
    for sig in existing:
        key = sig.get("dedupe_key") or f"url:{normalize_url(sig.get('url'))}" or sig.get("id")
        if key:
            by_key[key] = sig

    added = 0
    updated = 0
    for sig in incoming:
        key = sig.get("dedupe_key") or f"url:{normalize_url(sig.get('url'))}" or sig.get("id")
        if not key:
            continue
        prev = by_key.get(key)
        if prev is None:
            by_key[key] = sig
            added += 1
        else:
            first_seen = prev.get("first_seen_at") or sig.get("first_seen_at")
            merged = dict(prev)
            merged.update(sig)
            merged["first_seen_at"] = first_seen
            # Keep the higher historical score if metrics temporarily dipped, else latest
            merged["score"] = max(int(sig.get("score") or 0), int(prev.get("score") or 0))
            by_key[key] = merged
            updated += 1

    merged_list = list(by_key.values())
    merged_list.sort(
        key=lambda s: (
            int(s.get("score") or 0),
            int(s.get("metric_primary") or 0),
            s.get("last_seen_at") or "",
        ),
        reverse=True,
    )
    return merged_list, added, updated


def md_escape(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").replace("|", "\\|").strip()


def render_live_signals_md(
    signals: list[dict[str, Any]],
    sources_status: list[dict[str, Any]],
    generated_at: str,
    added: int,
    updated: int,
) -> str:
    lines: list[str] = [
        "# GoldRush Live Signals Feed",
        "",
        f"> Auto-generated by `scout/scout.py` at `{generated_at}`. "
        f"Total tracked signals: **{len(signals)}** (new this run: **{added}**, updated: **{updated}**).",
        "",
        "## Endpoint Health",
        "",
        "| Source | Status | Fetched | Notes |",
        "| :--- | :--- | ---: | :--- |",
    ]

    for st in sources_status:
        status_badge = "OK" if st["ok"] else "WARN"
        note = md_escape(st.get("note") or "Live response parsed")
        lines.append(f"| {md_escape(st['label'])} | {status_badge} | {st['count']} | {note} |")

    lines.extend(
        [
            "",
            "## Top Ranked Signals (Score 0–100)",
            "",
            "Scoring weights: **Engagement (35)** + **Monetization Intent (30)** + **Pain/Viral Hook (20)** + **Recency (15)**.",
            "",
            "| Rank | Score | Source | Signal | Traction | Suggested Rail | Tags |",
            "| ---: | :---: | :--- | :--- | :--- | :--- | :--- |",
        ]
    )

    top_signals = signals[:40]
    for idx, sig in enumerate(top_signals, start=1):
        title = md_escape(sig.get("title") or "Untitled")
        if len(title) > 72:
            title = title[:69] + "..."
        url = sig.get("url") or sig.get("discussion_url") or "#"
        discussion_url = sig.get("discussion_url")
        link_cell = f"[{title}]({url})"
        if discussion_url and discussion_url != url:
            link_cell += f" ([thread]({discussion_url}))"

        p_val = sig.get("metric_primary", 0)
        p_lbl = sig.get("metric_primary_label", "pts")
        s_val = sig.get("metric_secondary", 0)
        s_lbl = sig.get("metric_secondary_label", "cmts")
        traction = f"{p_val} {p_lbl}, {s_val} {s_lbl}"

        tags = ", ".join(f"`{t}`" for t in (sig.get("tags") or [])[:4]) or "—"
        rail = md_escape(sig.get("suggested_rail") or "Stripe")
        src = md_escape(sig.get("source_label") or sig.get("source") or "")
        lines.append(
            f"| {idx} | **{sig.get('score', 0)}** | {src} | {link_cell} | {traction} | {rail} | {tags} |"
        )

    # Highlight top pain-point Ask HN signals separately for quick opportunity mining
    ask_signals = [s for s in signals if s.get("source") == "hn_ask_pain"][:10]
    if ask_signals:
        lines.extend(
            [
                "",
                "## High-Intent Pain Points (Ask HN)",
                "",
            ]
        )
        for sig in ask_signals:
            title = md_escape(sig.get("title") or "")
            url = sig.get("discussion_url") or sig.get("url") or "#"
            pts = sig.get("metric_primary", 0)
            cmts = sig.get("metric_secondary", 0)
            summary = md_escape(sig.get("summary") or "")
            lines.append(f"- **[{sig.get('score', 0)}/100]** [{title}]({url}) ({pts} pts, {cmts} comments)")
            if summary:
                lines.append(f"  - _{summary[:180]}{'...' if len(summary) > 180 else ''}_")

    # Highlight rising GitHub repos
    gh_signals = [s for s in signals if s.get("source") == "github_rising"][:10]
    if gh_signals:
        lines.extend(
            [
                "",
                "## Rapidly Rising GitHub Repos (`created:>2026-11-01 stars:>50`)",
                "",
            ]
        )
        for sig in gh_signals:
            title = md_escape(sig.get("title") or "")
            url = sig.get("url") or "#"
            stars = sig.get("metric_primary", 0)
            lang = sig.get("language") or "n/a"
            summary = md_escape(sig.get("summary") or "")
            lines.append(f"- **[{sig.get('score', 0)}/100]** [{title}]({url}) — {stars} stars (`{lang}`)")
            if summary:
                lines.append(f"  - _{summary[:180]}{'...' if len(summary) > 180 else ''}_")

    lines.append("")
    return "\n".join(lines)


def main() -> int:
    BASE_DIR.mkdir(parents=True, exist_ok=True)
    now_iso = utc_now_iso()

    existing_signals = load_existing_ideas()
    incoming_signals: list[dict[str, Any]] = []
    sources_status: list[dict[str, Any]] = []

    for idx, endpoint in enumerate(ENDPOINTS):
        if idx > 0:
            time.sleep(0.5)
        payload, err = fetch_json(endpoint["url"], endpoint["kind"])
        if err or payload is None:
            print(f"[warn] {endpoint['label']}: {err}", file=sys.stderr)
            sources_status.append(
                {
                    "id": endpoint["id"],
                    "label": endpoint["label"],
                    "ok": False,
                    "count": 0,
                    "note": err or "Unknown fetch failure",
                }
            )
            continue

        if endpoint["kind"] == "hn":
            parsed = parse_hn_hits(payload, endpoint, now_iso)
        else:
            parsed = parse_github_items(payload, endpoint, now_iso)

        incoming_signals.extend(parsed)
        sources_status.append(
            {
                "id": endpoint["id"],
                "label": endpoint["label"],
                "ok": True,
                "count": len(parsed),
                "note": "OK",
            }
        )
        print(f"[ok] {endpoint['label']}: {len(parsed)} signals")

    merged_signals, added, updated = merge_signals(existing_signals, incoming_signals)

    out_payload = {
        "schema_version": 1,
        "generated_at": now_iso,
        "total_signals": len(merged_signals),
        "new_this_run": added,
        "updated_this_run": updated,
        "sources_status": sources_status,
        "signals": merged_signals,
    }
    IDEAS_JSON_PATH.write_text(
        json.dumps(out_payload, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )

    md_text = render_live_signals_md(
        signals=merged_signals,
        sources_status=sources_status,
        generated_at=now_iso,
        added=added,
        updated=updated,
    )
    LIVE_SIGNALS_MD_PATH.write_text(md_text, encoding="utf-8")

    print(
        f"[done] Saved {len(merged_signals)} total signals "
        f"({added} new, {updated} updated) -> {IDEAS_JSON_PATH.name}, {LIVE_SIGNALS_MD_PATH.name}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
