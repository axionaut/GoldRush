#!/usr/bin/env python3
"""Run all 5 GoldRush people-free market & protocol engines and log summary."""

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
    ("pred-arb", ROOT_DIR / "engines" / "pred-arb" / "scanner.py"),
    ("triangular-arb", ROOT_DIR / "engines" / "triangular-arb" / "scanner.py"),
    ("bug-hunter", ROOT_DIR / "engines" / "bug-hunter" / "scanner.py"),
    ("seed-hunter", ROOT_DIR / "engines" / "seed-hunter" / "scanner.py"),
]


def main() -> int:
    ok_count = 0
    for name, script in ENGINES:
        res = subprocess.run([sys.executable, str(script)], check=False)
        if res.returncode == 0:
            ok_count += 1
        else:
            print(f"[warn] Engine '{name}' exited with code {res.returncode}", file=sys.stderr)

    parts: list[str] = []
    try:
        fa = json.loads((ROOT_DIR / "engines" / "funding-arb" / "RESULTS.json").read_text(encoding="utf-8"))
        top = fa["top_opportunities"][0]
        pp = fa["paper_portfolio"]
        parts.append(f"Funding #1: {top['symbol']} {top['apy_pct']}% APY; Paper ${pp['equity_usd']:,.2f}")
    except Exception:
        pass

    try:
        sa = json.loads((ROOT_DIR / "engines" / "spot-arb" / "RESULTS.json").read_text(encoding="utf-8"))
        top = sa["spreads"][0]
        parts.append(f"Spot #1: {top['asset']} net {top['net_spread_pct']}%")
    except Exception:
        pass

    try:
        dy = json.loads((ROOT_DIR / "engines" / "defi-yield" / "RESULTS.json").read_text(encoding="utf-8"))
        top = dy["top_pools"][0]
        parts.append(f"DeFi #1: {top['project']} {top['symbol']} {top['apy_base_pct']}% APY")
    except Exception:
        pass

    try:
        pa = json.loads((ROOT_DIR / "engines" / "pred-arb" / "RESULTS.json").read_text(encoding="utf-8"))
        if pa.get("top_opportunities"):
            top = pa["top_opportunities"][0]
            parts.append(f"Pred #1: {top['apy_pct']}% APY ({top['venue']})")
    except Exception:
        pass

    try:
        ta = json.loads((ROOT_DIR / "engines" / "triangular-arb" / "RESULTS.json").read_text(encoding="utf-8"))
        if ta.get("cycles"):
            top = ta["cycles"][0]
            parts.append(f"Tri #1: {top['gross_pct']:+.3f}% ({top['venue']})")
    except Exception:
        pass

    try:
        bh = json.loads((ROOT_DIR / "engines" / "bug-hunter" / "RESULTS.json").read_text(encoding="utf-8"))
        parts.append(f"BugHunter: {bh.get('total_zero_kyc_targets', 0)}/{bh.get('scopes_scanned', 0)} scopes ({len(bh.get('verified_findings', []))} findings)")
    except Exception:
        pass

    try:
        sh = json.loads((ROOT_DIR / "engines" / "seed-hunter" / "RESULTS.json").read_text(encoding="utf-8"))
        op_cost = sh.get("live_l2_gas_costs", {}).get("optimism", {}).get("total_flash_arb_cost_usd")
        if op_cost is not None:
            parts.append(f"SeedHunter: OP flash ${op_cost:.6f}/tx")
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
