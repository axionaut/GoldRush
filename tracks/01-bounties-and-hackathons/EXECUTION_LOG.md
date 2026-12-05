# Zero-KYC Code Bounty Execution Log

**Timestamp (UTC):** `2026-12-05T07:13:24Z`  
**Executor:** GoldRush Zero-KYC Code Bounty Executor  
**Local Toolchain:** Windows (PowerShell 5.1), Python `3.14.5`, Node `v20.12.2`, Git `2.40.1.windows.1` (`axionaut`, `gh` CLI not installed, `bun` not installed)

---

## Executive Summary

- **Outcome:** **0 candidates passed all 3 strict pre-flight gates.** Per protocol, no PR was forced or submitted.
- **Sources Queried Live:**
  - `app.lightningbounties.com` (`/api/issues/?limit=100` — 85 total issues, 23 open & unclaimed; `/api/rewards/` — 208 rewards)
  - `bounties.monero.social` (`/api/v1/posts?status=open` — 30 open/started posts)
  - GitHub Search API (open issues with BTC / Lightning / sats / XMR / Monero / USDC / `lightningbounties` signals; Algora, Opire, `CodyTseng/jumble#157`, `bad-antics/lateralus-lang`, and synthetic/bot-trap repos excluded)
  - Ubiquity DevPool Directory (`ubiquity/devpool-directory` `__STORAGE__/partner-open-issues.json` — 79 open priced issues across 23 repositories)
- **Empirical Gate 3 Clone & Test:** Cloned top active candidate `ubiquity/permit2-rpc-manager` (`#31`) into `.scratch/bounties/permit2-rpc-manager`. `npm install --ignore-scripts` and `npm run check:worker` (`tsc`) succeeded, while `npm run test:workers` failed at `scripts/test-workers.mjs:14` (`AssertionError`: requires pinned `Bun 1.4.0`; `miniflare@5.20261012.1-beta` and `wrangler@4.151.1` also warn `node >= 22.0.0`). In addition, `#31` failed Gate 2 because `ubiquity-os` Bot auto-closed all 6 external PRs (`#32`, `#33`, `#34`, `#35`, `#36`, `#42`) and `PR #41` (`Sentinel repair: issue 31` by `ubiquity-sentinel[bot]`) is already open.
- **Implemented Diff / Branch / PR Status:** None submitted (all live candidates blocked by Gate 1, Gate 2, or Gate 3).

---

## Strict Pre-Flight Gate Criteria

1. **Gate 1 (Zero-KYC Direct Crypto):** Direct BTC / Lightning / XMR / USDC (or ERC-20 Permit2 crypto) payout with zero KYC.
2. **Gate 2 (Active & Uncrowded Repo):** GitHub issue is `OPEN`, maintainer merged PRs within the last 30 days (`>= 2026-11-05`), comments do not state bounties are dead/unpaid/restricted, `<= 2` competing open PRs exist, and PRs are not auto-closed/blocked.
3. **Gate 3 (Local Toolchain & Baseline Tests):** Compatible with `Python 3.14.5` or `Node v20.12.2` on Windows/PowerShell 5.1, and local clone dependency install + baseline test suite pass cleanly.

---

## Candidates Evaluated & Gate Results

### 1. `app.lightningbounties.com` (All 23 Open & Unclaimed Platform Issues Checked)

| Candidate | Reward | Gate 1 | Gate 2 | Gate 3 | Exact Failure Reason |
|---|---|---|---|---|---|
| `PrimalHQ/primal-web-app#133` | 50,000 sats | PASS | **FAIL** | N/A | Last merged PR `2023-05-03` (>3 years stale); **26 competing open PRs** (`#201–#249`). |
| `PrimalHQ/primal-ios-app#206` | 50,010 sats | PASS | **FAIL** | **FAIL** | Last merged PR `2026-09-02` (>30 days); **12 competing open PRs**; Swift/iOS (not Python/Node). |
| `PrimalHQ/primal-android-app#1055` | 50,000 sats | PASS | **FAIL** | **FAIL** | **13 competing open PRs** (`#1056–#1122`); Kotlin/Android (not Python/Node). |
| `CodyTseng/jumble#157` | 2,000 sats | PASS | **FAIL** | **FAIL** | Explicitly excluded; `bitcoinuser` commented `"No bounties will be paid."`, `CreatePullRequest` restricted, `package.json` requires `node >=24.22.1`. |
| `CodyTseng/jumble#112` | 21 sats active (10,000 expired) | PASS | **FAIL** | **FAIL** | **5+ competing PRs/branches** (`PR #746`, `SatStack88`, `cornerblue`, `UniSyncInc2212`, `ocakciomursel-pixel`); `package.json` requires `node >=24.22.1`. |
| `CodyTseng/jumble#141` | **0 sats active** (10,000 expired) | **FAIL** | N/A | **FAIL** | `unexpired_total_rewards = 0`; `package.json` requires `node >=24.22.1`. |
| `CodyTseng/jumble#283, #128, #83, #42, #230, #15` | 0–10,200 sats | PASS | **FAIL** | **FAIL** | All 6 issues are `CLOSED` on GitHub (`node >=24.22.1`). |
| `lnbits/lnbits#2581` | 20,000 sats | PASS | **FAIL** | N/A | Issue is `CLOSED` on GitHub. |
| `MagnivOrg/prompt-layer-library#254` | 5,200 sats | PASS | **FAIL** | N/A | Issue is `CLOSED` on GitHub. |
| `chainwayxyz/clementine#343` | 6,500 sats | PASS | **FAIL** | **FAIL** | Issue is `CLOSED` on GitHub; Rust codebase. |
| `gitroomhq/postiz-app#1603, #1586` | 100 sats each | PASS | **FAIL** | N/A | Both issues are `CLOSED` on GitHub. |
| `Lightning-Bounties/our-blog#4` | 21 sats active | PASS | **FAIL** | N/A | Issue is `CLOSED` on GitHub. |
| `BrantaOps/branta-core#20, #55, #98` & `BrantaOps/bugs#1` | 377–17,990 sats | PASS | **FAIL** | N/A | All 4 URLs return `HTTP 404 Not Found` on GitHub. |
| `cryptoadvance/specter-diy#359` | 11 sats | PASS | **FAIL** | **FAIL** | **4 competing open PRs** (`#360, #362, #365, #391`); MicroPython STM32 firmware. |
| `3rdIteration/SerialBarcodeReaderTools#2` | Docs issue | — | **FAIL** | N/A | Last commit `2025-04-18` (>19 months stale); multiple open PRs (`#3, #5, #6, #7`). |
| `octoberjackie/Design-Contest-...#1,#2,#3` | 5,000 sats | PASS | **FAIL** | N/A | `#1` is `CLOSED` on GitHub; last commit `2025-07-01`; non-code Twitter image contest. |

### 2. Ubiquity DevPool Directory (`ubiquity/devpool-directory`, 79 Priced Open Issues Across 23 Repos)

Across all 23 repositories in `partner-open-issues.json`, **21 repositories had zero commits since at least `2026-10-28`** (e.g., `ubiquity-os/ubiquity-os-kernel` `2026-10-28`, `ubiquity/pay.ubq.fi` `2026-10-12`, `ubiquity/ts-template` `2026-09-23`, `ubiquity/ubiquity-dollar` `2026-02-08`, `ubiquity-os-marketplace/text-vector-embeddings` `2026-04-21`). Only 2 repositories had commits within 30 days (`>= 2026-11-05`):

| Candidate | Reward | Gate 1 | Gate 2 | Gate 3 | Exact Failure Reason |
|---|---|---|---|---|---|
| `ubiquity/permit2-rpc-manager#31` | `Price: 75 USD` (ERC-20 Permit2 via `pay.ubq.fi`) | PASS | **FAIL** | **FAIL** | **Gate 2:** `ubiquity-os` Bot auto-closed all 6 external PRs (`#32, #33, #34, #35, #36, #42`); `PR #41` (`ubiquity-sentinel[bot]`) already open; only `0x4007`'s `PR #43` (2026-12-04) and automated whitelist updates committed since `2026-10-18`. **Gate 3 (empirically tested in `.scratch/bounties/permit2-rpc-manager`):** `npm install --ignore-scripts` (166 packages) and `npm run check:worker` (`tsc`) passed, but `npm run test:workers` failed at `scripts/test-workers.mjs:14` (`AssertionError: null !== 0`) because it requires pinned `Bun 1.4.0` (not installed), and `miniflare`/`wrangler` require `Node >=22.0.0` (local `v20.12.2`). |
| `ubiquity/ubq.fi-router#37` | `Price: 75 USD` | PASS | **FAIL** | **FAIL** | **Gate 2:** Issue publication note states target `src/utils/revision-footer.ts` does not exist on live `main` (reviewed head `06748e4f` unpushed). **Gate 3:** Uses `bun test` / `bun build` (`bun` not installed). |

### 3. `bounties.monero.social` (All 30 Open/Started Posts Checked)

| Candidate | Reward | Gate 1 | Gate 2 | Gate 3 | Exact Failure Reason |
|---|---|---|---|---|---|
| `bounties.monero.social#166` (Port `haveno-ts` to Dart) | 1.000 XMR | PASS | **FAIL** | **FAIL** | 2 competing packages already published on `pub.dev`; requires Dart (not Python/Node). |
| `bounties.monero.social#185` (Bisq auto-confirm for Haveno) | 0.240 XMR | PASS | **FAIL** | **FAIL** | Requires prior maintainer concept ACK on `haveno-dex/haveno`; Java codebase. |
| `haveno-dex/haveno#83` (Multiple destinations `make_uri`/`parse_uri`) | $350 in XMR | PASS | **FAIL** | **FAIL** | Requires upstream C++ PR merged in `monero-project/monero` (`monero-wallet-rpc`); Java/C++. |
| `bounties.monero.social#163, #207, #201, #90, #168, #147, #104, #93, #5, #45, #83, #91, #112` | 1.2–101.2 XMR | PASS | **FAIL** | — | Marked `status=started` (already claimed/in progress) and/or non-Python/Node (Android, iOS, Rust, C++, Linux distro). |
| `bounties.monero.social#99, #3` | 3.600 / 6.120 XMR | PASS | **FAIL** | — | Hosted live Twitter/X bot operations without an active target PR repository. |
| `bounties.monero.social#51, #27, #46, #49, #52, #68, #128, #136, #140, #141, #150, #180` | 0.789–101.2 XMR | PASS | **FAIL** | **FAIL** | Video contest / paper wallet / full project forks (RoboSats/Cashu/Lnp2pBot) / Java/C++/Rust/Dart/Flutter/Docker stacks outside Python 3.14.5 & Node v20.12.2 single-PR scope. |

### 4. GitHub Search Candidates (Non-Algora / Non-Opire Crypto Signals)

| Candidate | Reward Signal | Gate 1 | Gate 2 | Gate 3 | Exact Failure Reason |
|---|---|---|---|---|---|
| `stackernews/stacker.news` (`#3335`, `#3319`, `#3316`, `#3321`, `#3327`) | Case-by-case BTC | **UNCERTAIN** | **FAIL** | **FAIL** | `README.md` states payouts are discretionary case-by-case (no guaranteed bounty per issue, soliciting payouts causes ban); `package.json` requires `node >=22.21.0 <23` (incompatible with `v20.12.2`) + Docker/Postgres/LND (`./sndev`). |
| `shaiananvari8/zeroeye#1` | `$35 BOUNTY` | **UNCERTAIN** | **FAIL** | — | `merged=[]` (0 merged PRs in repo); **22 competing open PRs** (`#4–#32`). |
| `rustemmustafingovua-byte/agent-x402#1` | Solana USDC feature (no bounty confirmed) | **FAIL** | **FAIL** | — | No funded bounty stated in issue; last commit `2026-10-29` (>30 days stale); competing `PR #17` already open. |
| `hanzoai/cloud#16` | `bounty` label (unfunded HIP) | **UNCERTAIN** | **FAIL** | **FAIL** | `go.mod` (`go 1.27.1`, not Python/Node); 6+ competing proposal comments without maintainer response. |
| `anatolykoptev/go-job#348` | Mentioned LB URL only | **FAIL** | — | **FAIL** | Not a paid bounty; Go codebase (`internal/engine/jobs/*.go`). |
| `livepeer/go-livepeer#1815` | `75.0 USD` (locked) | **UNCERTAIN** | **FAIL** | **FAIL** | Issue is `locked: True`; 4+ competing open PRs (`#3904, #3907, #3908...`); Go codebase. |
| `Mantitup-Org/vista#61` | Open bug-hunt call | **UNCERTAIN** | **FAIL** | — | Last commit `2026-10-02` (>60 days stale); broad framework-wide hunt, not a scoped funded issue. |
| `ZhiliangTech/deskshell#3` | None | **FAIL** | — | — | Issue explicitly states `"Nothing on this board is funded. No bounty program... no crypto."` |
| `xpex-systems-ai/GXEON-Wallet-Command-Center#3` | N/A | **FAIL** | — | — | Meta tracking issue for another agent's bounty sweep (not a funded bounty). |
| `WholeTroutMedia/*`, `bounty-plaza`, `UnsafeLabs/Bounty-Hunters`, `SecureBananaLabs/bug-bounty`, `oss-hunter-livefire`, `s6pa1rta3n-lab/universal_bounty_fleet` | Synthetic/Trap | **FAIL** | — | — | Excluded synthetic/benchmark/bot-trap repositories (matching `scan_bounties.py` blocklist). |

---

## Local Verification Artifacts

- **Cloned test workspace:** `.scratch/bounties/permit2-rpc-manager` (gitignored via `.scratch/`).
- **Commands executed in `.scratch/bounties/permit2-rpc-manager`:**
  - `npm install --ignore-scripts` -> exit `0` (`166` packages installed; `EBADENGINE` warnings for `miniflare@5.20261012.1-beta`, `wrangler@4.151.1`, `@cloudflare/kv-asset-handler@0.5.0` requiring `node >=22.0.0` and `undici@7.29.1` requiring `node >=20.18.1`).
  - `npm run check:worker` (`tsc --project packages/permit2-rpc-server/tsconfig.worker.json`) -> exit `0`.
  - `npm run test:workers` (`node scripts/test-workers.mjs && ...`) -> exit `1` (`AssertionError [ERR_ASSERTION]: Expected values to be strictly equal: null !== 0` at `scripts/test-workers.mjs:14`, asserting `bun --version === "1.4.0"`).
