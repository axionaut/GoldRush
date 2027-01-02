#!/usr/bin/env python3
"""Gate 0 Script Linter for Unseen Scale (Boardroom #06 / GR-D013).

Stdlib-only CLI that validates Unseen Scale episode scripts (JSON or plain text)
BEFORE ChatterboxTTS voice generation or visual rendering.

Hard Errors (exit 1):
  - Spoken word count outside [--min-words, --max-words] (default 105..135 for EXP-007 46-54s Shorts)
  - Hyphens, en-dashes, or em-dashes inside TTS spoken strings
  - Banned AI words & ASR traps (quietly, whisper, beacon, unfold, fragile embrace,
    it's easy to forget, brutally honest, delve, tapestry, testament, farthest)
  - AI-slop intensifiers (single, zero, full, entire, total, pure)

Warnings (reported; exit 1 only with --strict-warnings):
  - Preachy / vague Roots-Rule clichés ("Today we still...", "On Earth right now...", etc.)
  - Rhetorical question ending (final spoken beat ends with '?')
  - Bolted-on "Tomorrow:" / "Next episode" verbal glue (GR-D005)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import sys
from typing import Any

BANNED_WORDS_AND_PHRASES = (
    "quietly",
    "whisper",
    "whispers",
    "whispered",
    "whispering",
    "beacon",
    "beacons",
    "unfold",
    "unfolds",
    "unfolding",
    "fragile embrace",
    "it's easy to forget",
    "brutally honest",
    "delve",
    "delves",
    "delving",
    "tapestry",
    "testament",
    "farthest",
)

AI_SLOP_INTENSIFIERS = (
    "single",
    "zero",
    "full",
    "entire",
    "total",
    "pure",
)

CLICHE_WARNINGS = (
    "today we still",
    "on earth right now",
    "right now, we",
    "in today's world",
    "news cycle",
    "drown in noise",
    "tomorrow:",
    "next episode",
    "stay tuned",
)

DASH_CHARS = ("-", "\u2013", "\u2014", "\u2212")


def _whole_phrase_regex(phrase: str) -> re.Pattern[str]:
    escaped = re.escape(phrase)
    # Use word boundaries on alphanumeric edges so phrases like "tomorrow:" match cleanly.
    prefix = r"\b" if phrase[0].isalnum() else ""
    suffix = r"\b" if phrase[-1].isalnum() else ""
    return re.compile(f"{prefix}{escaped}{suffix}", re.IGNORECASE)


def count_words(text: str) -> int:
    return len(re.findall(r"[A-Za-z0-9]+(?:'[A-Za-z0-9]+)?", text))


def lint_script(
    label: str,
    beats: list[str],
    min_words: int = 105,
    max_words: int = 135,
) -> dict[str, Any]:
    cleaned_beats = [b.strip() for b in beats if b and b.strip()]
    full_text = " ".join(cleaned_beats)
    words = count_words(full_text)

    errors: list[str] = []
    warnings: list[str] = []

    # 1. Word count check
    if words < min_words or words > max_words:
        errors.append(
            f"word_count={words} outside target range [{min_words}, {max_words}]"
        )

    # 2. Hyphens / em-dashes / en-dashes in TTS strings
    for idx, beat in enumerate(cleaned_beats):
        found_dashes = [ch for ch in DASH_CHARS if ch in beat]
        if found_dashes:
            names = [f"U+{ord(ch):04X} ({ch})" for ch in found_dashes]
            errors.append(
                f"beat[{idx}] contains disallowed dash/hyphen in TTS text: {', '.join(names)}"
            )

    # 3. Banned AI words & ASR trap words
    for phrase in BANNED_WORDS_AND_PHRASES:
        if _whole_phrase_regex(phrase).search(full_text):
            errors.append(f"banned_word: '{phrase}'")

    # 4. AI-slop intensifiers
    for word in AI_SLOP_INTENSIFIERS:
        if _whole_phrase_regex(word).search(full_text):
            errors.append(f"ai_slop_intensifier: '{word}'")

    # 5. Cliché / forced Roots-Rule / bolted-on glue warnings
    for phrase in CLICHE_WARNINGS:
        if _whole_phrase_regex(phrase).search(full_text):
            warnings.append(f"cliche_or_glue: '{phrase}'")

    # 6. Rhetorical question ending warning
    if cleaned_beats and cleaned_beats[-1].rstrip().endswith("?"):
        warnings.append("rhetorical_question_ending: final spoken beat ends with '?'")

    return {
        "label": label,
        "word_count": words,
        "beat_count": len(cleaned_beats),
        "errors": errors,
        "warnings": warnings,
        "passed": len(errors) == 0,
    }


def extract_scripts_from_json(
    data: Any, source_name: str, episode_filter: str | None = None
) -> list[tuple[str, list[str]]]:
    items = data if isinstance(data, list) else [data]
    results: list[tuple[str, list[str]]] = []
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            continue
        label = str(
            item.get("prefix")
            or item.get("episode")
            or item.get("title")
            or f"{source_name}[{idx}]"
        )
        if episode_filter and episode_filter.lower() not in label.lower():
            continue
        if isinstance(item.get("beats"), list):
            beats = [
                str(b.get("tts_text") or b.get("text") or "")
                for b in item["beats"]
                if isinstance(b, dict)
            ]
        elif isinstance(item.get("tts_text"), str):
            beats = [item["tts_text"]]
        elif isinstance(item.get("script"), str):
            beats = [p for p in item["script"].splitlines() if p.strip()]
        else:
            beats = []
        results.append((label, beats))
    return results


def load_targets(
    paths: list[str], inline_text: str | None, episode_filter: str | None
) -> list[tuple[str, list[str]]]:
    targets: list[tuple[str, list[str]]] = []
    if inline_text is not None:
        beats = [p for p in inline_text.splitlines() if p.strip()]
        targets.append(("inline", beats))

    for raw_path in paths:
        path = Path(raw_path)
        if not path.exists():
            raise FileNotFoundError(f"Script file not found: {path}")
        raw = path.read_text(encoding="utf-8")
        if path.suffix.lower() == ".json":
            data = json.loads(raw)
            targets.extend(extract_scripts_from_json(data, path.name, episode_filter))
        else:
            beats = [p for p in raw.splitlines() if p.strip()]
            targets.append((path.name, beats))
    return targets


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Gate 0 Script Linter for Unseen Scale (GR-D013)."
    )
    ap.add_argument("files", nargs="*", help="Path(s) to script .json or .txt files.")
    ap.add_argument("--text", default=None, help="Lint an inline script string.")
    ap.add_argument(
        "--episode",
        default=None,
        help="Optional substring filter for multi-episode JSON files (e.g. s1_ep04).",
    )
    ap.add_argument(
        "--min-words",
        type=int,
        default=105,
        help="Minimum spoken word count (default: 105 for EXP-007 46-54s Shorts).",
    )
    ap.add_argument(
        "--max-words",
        type=int,
        default=135,
        help="Maximum spoken word count (default: 135 for EXP-007 46-54s Shorts).",
    )
    ap.add_argument(
        "--strict-warnings",
        action="store_true",
        help="Fail with exit 1 if any warnings are present.",
    )
    ap.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON summary.",
    )
    args = ap.parse_args()

    if not args.files and args.text is None:
        ap.error("Provide at least one script file path or --text.")

    targets = load_targets(args.files, args.text, args.episode)
    if not targets:
        print("[SCRIPT_LINT] No matching scripts found.", file=sys.stderr)
        return 2

    reports = [
        lint_script(label, beats, min_words=args.min_words, max_words=args.max_words)
        for label, beats in targets
    ]

    overall_pass = all(
        r["passed"] and (not args.strict_warnings or not r["warnings"])
        for r in reports
    )

    if args.json:
        print(
            json.dumps(
                {
                    "passed": overall_pass,
                    "min_words": args.min_words,
                    "max_words": args.max_words,
                    "reports": reports,
                },
                indent=2,
            )
        )
    else:
        for r in reports:
            status = "PASS" if r["passed"] else "FAIL"
            print(
                f"[SCRIPT_LINT] {r['label']}: {status} "
                f"(words={r['word_count']}, beats={r['beat_count']}, "
                f"errors={len(r['errors'])}, warnings={len(r['warnings'])})"
            )
            for err in r["errors"]:
                print(f"  ERROR: {err}")
            for warn in r["warnings"]:
                print(f"  WARN : {warn}")

    return 0 if overall_pass else 1


if __name__ == "__main__":
    raise SystemExit(main())
