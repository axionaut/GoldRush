# Track 1 Attack Plan: Top Bounties & December 2026 Hackathon

*Generated: 2026-12-05 | Sources: [`LIVE_BOUNTIES.md`](LIVE_BOUNTIES.md), [`live_bounties.json`](live_bounties.json), [`RADAR.md`](RADAR.md)*

> **Note on Reward Verification:** In the latest unauthenticated run of `scan_bounties.py`, GitHub's core REST API quota (`60 req/hr`) was exhausted, so `LIVE_BOUNTIES.md` shows `Unspecified` for `💎 Bounty` issues whose `/bounty $X` command sits in comments rather than the issue body. Earlier in this session (via GitHub Issues Comments API), we directly verified the Algora bot payout banners on the top three targets below. Run `scan_bounties.py` with `GITHUB_TOKEN` set to populate every Algora/Opire/Lightning comment reward automatically.

---

## Top 3 Highest-ROI Funded Open Bounties

### Target 1: `getdozer/dozer#1659` — Support for `IN` clause in streaming SQL
- **URL:** https://github.com/getdozer/dozer/issues/1659
- **Payout & Rail:** **$600** via **Algora** (verified in issue comments: `/bounty $600` and `algora-pbc[bot]` banner `## 💎 $600 bounty [• Dozer Data]`)
- **Stack:** Rust (streaming SQL engine / DAG operators)
- **Competition / Status:** 45 comments; earlier comments note static `IN (value1, value2, ...)` edge cases and the remaining dynamic `IN (SELECT ...)` two-input mark-join scope on `main`.
- **What It Requires:**
  1. Support `WHERE column_name IN (value1, value2, ...)` and remaining `IN (SELECT ...)` semantics in Dozer's streaming SQL pipeline.
  2. Handle streaming `Operation` transitions accurately on `INSERT`, `UPDATE` (old vs. new row match transitions: propagate `UPDATE`, convert non-match→match into `INSERT`, or skip), and `DELETE`.
- **Execution Checklist:**
  - [ ] Check open/closed PRs referencing `#1659` on `getdozer/dozer` to confirm which sub-cases (static list vs. `IN (SELECT ...)` / `NULL` handling) remain unmerged on `main`.
  - [ ] Fork and clone `getdozer/dozer`; run `cargo test` in the `dozer-sql` crate to establish a green baseline.
  - [ ] Comment `/attempt #1659` on the issue with a concise implementation plan targeting only the remaining unmerged `IN` scope.
  - [ ] Implement the SQL planner/processor changes and add unit + streaming DAG transition tests covering `INSERT`, `UPDATE`, `DELETE`, and `NULL` edge cases.
  - [ ] Verify `cargo test` and `cargo clippy` pass locally, then open a PR with `/claim #1659` in the PR body.

---

### Target 2: `getdozer/dozer#1653` — WASM UDF support
- **URL:** https://github.com/getdozer/dozer/issues/1653
- **Payout & Rail:** **$600** via **Algora** (verified in issue comments: `/bounty $600` and `algora-pbc[bot]` banner `## 💎 $600 bounty [• Dozer Data]`)
- **Stack:** Rust + WebAssembly (`.wasm` / AssemblyScript UDF loading)
- **Competition / Status:** 30 comments (including recent `/attempt #1653` activity and PR `#2550` referenced in comments).
- **What It Requires:**
  1. Allow users to place `.wasm` UDF modules in the project directory (e.g., `udfs/wasm/my_function.wasm`).
  2. Parse `udfs.wasm` mappings from `dozer-config.yaml` (e.g., `my_function: udfs/wasm/my_function`).
  3. Load configured WASM functions on startup and register them in Dozer SQL so `SELECT my_function(field1, field2) FROM ...` executes cleanly.
- **Execution Checklist:**
  - [ ] Inspect PR `#2550` and any other open PRs on `#1653` to verify whether a complete implementation is already in review before investing build time.
  - [ ] Inspect existing UDF/expression registration in `dozer-sql` and config parsing in `dozer-types`.
  - [ ] Comment `/attempt #1653` with your architecture plan (WASM runtime crate choice, type marshaling, config schema, and error handling).
  - [ ] Implement startup `.wasm` loading, scalar UDF registry integration, and sample `.wasm` test fixtures + SQL execution tests.
  - [ ] Run full crate tests (`cargo test`), open PR referencing `/claim #1653`, and attach test output.

---

### Target 3: `onyx-dot-app/onyx#2281` — Jira Service Management Connector
- **URL:** https://github.com/onyx-dot-app/onyx/issues/2281
- **Payout & Rail:** **$250** via **Algora** (verified in issue comments: `/bounty 250` and `algora-pbc[bot]` banner `## 💎 $250 bounty [• Onyx (YC W24)]`; labeled `maintainer approved`, `💎 Bounty`)
- **Stack:** Python (Onyx / Danswer backend connector framework + Atlassian JSM REST API)
- **Competition / Status:** High visibility (211 comments); check open PRs carefully before starting.
- **What It Requires:**
  1. Implement a connector that pulls tickets from a specified Jira Service Management (JSM) project into Onyx's document index.
  2. Follow Onyx's connector architecture (previously `backend/danswer/connectors/README.md`, now under `onyx` connectors) supporting load/poll indexing, credentials, and tests.
- **Execution Checklist:**
  - [ ] Check open PRs linked to `#2281` on `onyx-dot-app/onyx` to confirm no approved PR is already queued for merge.
  - [ ] Read the existing Jira connector and connector creation README in `onyx-dot-app/onyx` to reuse auth, pagination, and rate-limit helpers.
  - [ ] Comment `/attempt #2281` with your concrete JSM API endpoint plan (service desk/request retrieval, comments/attachments, incremental poll checkpointing).
  - [ ] Implement the JSM connector, UI/schema registration (if required by Onyx's connector registry), and mocked pytest unit tests.
  - [ ] Run pytest and linters (`ruff`/`mypy`), then open a PR with `/claim #2281`.

---

### Honorable Mentions from `LIVE_BOUNTIES.md`
- **`arakoodev/EdgeChains#290`** (**$50**, `💎 Bounty`, `$50` — https://github.com/arakoodev/EdgeChains/issues/290): Smaller payout, clear TypeScript/JS SDK task (AWS Comprehend PII redaction class + tests + example + Loom video). Good quick win if you have an AWS test account.
- **`microg/GmsCore#2843`** (**$2,340**, BountyHub/Opire — https://github.com/microg/GmsCore/issues/2843): Largest dollar figure in the scan, but huge multi-month Android/WearOS framework scope (lower hourly ROI unless you already know MicroG internals).

---

## Best December 2026 Hackathon (from `RADAR.md`)

### **Codegeist 2026: Build with context. Ship with confidence.** (Atlassian)
- **Prize Pool:** **$120,000** (largest December 2026 pool in `RADAR.md`)
- **Deadline:** **December 22, 2026** (17 days of runway from Dec 5, 2026 — vs. Dec 15 for QNX Global Hackathon)
- **Platform / Stack:** **Atlassian Forge** + **Rovo / Teamwork Graph** (Jira, Confluence, Bitbucket, Jira Service Management)
- **Why Best ROI:** Serverless Node.js/TypeScript deployment via Forge CLI with zero hardware setup friction, huge prize pool across multiple tracks/categories, and direct synergy with Atlassian JSM APIs (overlapping with `onyx-dot-app/onyx#2281`).

### Codegeist 2026 Submission Execution Checklist
- [ ] **Register & Read Rules:** Register on Devpost (`codegeist2026.devpost.com`) and verify regional eligibility, solo/team rules, required Forge/Teamwork Graph integrations, and prize categories.
- [ ] **Environment Setup:** Install Node.js LTS, `@forge/cli`, authenticate via `forge login`, and spin up a free Atlassian Developer site with Jira + Confluence + Rovo enabled.
- [ ] **Scope a High-Impact Context-Aware App (Days 1–3):** Pick a narrow workflow pain point (e.g., automated incident/PR-to-JSM context triage or Rovo agent linking Bitbucket diffs + Confluence runbooks to Jira tickets).
- [ ] **Build & Deploy MVP on Forge (Days 4–10):** Implement `manifest.yml`, Forge UI Kit / Custom UI panels, Rovo/Teamwork Graph context calls, and deploy to a live test site (`forge deploy` + `forge install`).
- [ ] **Polish, Demo Video & Devpost Package (Days 11–15):** Record a crisp 2–3 minute end-to-end demo video, take clean screenshots, write architecture & setup docs, and verify test credentials for judges.
- [ ] **Submit Early (By Dec 20–21, ahead of Dec 22 deadline):** Submit on Devpost at least 24 hours before the Dec 22, 2026 cutoff to avoid upload/timezone issues.
