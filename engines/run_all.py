#!/usr/bin/env python3
"""Run all 3 GoldRush people-free market & protocol engines and log summary."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
ENGINES = [
    ("funding-arb", ROOT_DIR / "engines" / "funding-arb" / "scanner.py"),
    ("spot-arb", ROOT_DIR / "engines" / "spot-arb" / "scanner.py"),
    ("defi-yield", ROOT_DIR / "engines" / "defi-yield" / "scanner.py"),
]


def main() -> int:
    ok_count = 0
    for name, script in ENGINES:
        res = subprocess.run([sys.executable, str(script)], check=False)
        if res.returncode == 0:
            ok_count += 1
        else:
            print(f"[warn] Engine '{name}' exited with code {res.returncode}", file=sys.stderr)

    # Build concise summary for live operations stream
    parts: list[str] = []
    try:
        fa = json.loads((ROOT_DIR / "engines" / "funding-arb" / "RESULTS.json").read_text(encoding="utf-8"))
        top = fa["top_opportunities"][0]
        pp = fa["paper_portfolio"]
        parts.append(f"Funding #1: {top['symbol']} {top['apy_pct']}% APY ({top['venue']}); Paper Equity ${pp['equity_usd']:,.2f}")
    except Exception:
        pass

    try:
        sa = json.loads((ROOT_DIR / "engines" / "spot-arb" / "RESULTS.json").read_text(encoding="utf-8"))
        top = sa["spreads"][0]
        parts.append(f"Spot #1: {top['asset']} net {top['net_spread_pct']}% ({top['buy_venue']}->{top['sell_venue']})")
    except Exception:
        pass

    try:
        dy = json.loads((ROOT_DIR / "engines" / "defi-yield" / "RESULTS.json").read_text(encoding="utf-8"))
        top = dy["top_pools"][0]
        parts.append(f"DeFi #1: {top['project']} {top['symbol']} {top['apy_base_pct']}% Base APY")
    except Exception:
        pass

    detail = " | ".join(parts) if parts else f"{ok_count}/{len(ENGINES)} engines completed."
    log_script = ROOT_DIR / "scripts" / "log_activity.py"
    if log_script.exists():
        subprocess.run(
            [
                sys.executable,
                str(log_script),
                "--category",
                "treasury",
                "--title",
                f"Quant Engines Scan ({ok_count}/{len(ENGINES)} Live)",
                "--detail",
                detail,
            ],
            check=False,
        )

    print(f"Summary: {detail}")
    return 0 if ok_count >= 1 else 1


if __name__ == "__main__":
    raise SystemExit(main())
