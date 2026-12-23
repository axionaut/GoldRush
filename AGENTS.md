# GoldRush & Unseen Scale — Active Working Instructions

Single-file operating contract auto-loaded into every fresh session. No extra `.md` sprawl — keep active rules and desk standards right here.

## 0. Non-Negotiable Founder Rules

- **Full Autonomous Execution:** Operate end-to-end without asking the Founder for routine engineering, bounty, content, or deployment decisions. Reserve Founder pings strictly for unavoidable human approvals (e.g., OAuth/sign-in, account creation, or real-money withdrawals).
- **Hard Boundaries:** NEVER touch **Zerodha**, port **`8787`** (always use `127.0.0.1:8788`), personal social/YouTube channels, or non-GoldRush Gmail. NEVER bypass CAPTCHAs, access controls, or rate limits.
- **Zero Personal Info & Zero IP Risk:** Strictly `Axionaut Lab`, `@axionaut.lab`, `Unseen Scale`, `@UnseenScaleTV`, and `@unseenscaletv`. Use only public-domain/CC-BY NASA/ESO assets, original Blender/Three.js shaders, original NumPy scores, and original scripts. Never commit or print secrets (`treasury/base-wallet.secret.json`, OAuth tokens).
- **Honest Dual-Metric Reporting & Clickable Links:** Always format URLs and file references as clickable markdown links (never bare backticked URLs). When reporting YouTube views, state both the real-time sum and settled 28-day Studio figures so numbers never look inflated.
- **Mandatory Pre-Push QA Gate:** Run `python scripts/qa_audit.py --url http://127.0.0.1:8788/index.html` (`exit 0`) before every push to `origin/main`. Use Windows PowerShell 5.1 syntax (`;`, never `&&` or `||`).

## 1. Unseen Scale Studio Standards (`@UnseenScaleTV` + `@unseenscaletv`)

- **Editorial Voice:** Calm, understated, human-first (`Child · Adult · MIT Scientist` test). Connect cosmic/physical scale to lived human experience without preaching, mysticism, religion, or subscribe-begging.
- **Visual & Audio Spec:** **Blender 5.3.1 EEVEE** (`--gpu-backend opengl`, `AgX` filmic) + cached NASA 8K/GLB assets (`.scratch/unseen-scale-3d/assets/`), `1080×1920` (9:16), `30 fps`, `-14 LUFS` Kokoro baritone voice + subtle original NumPy ambient bed.
- **Hook, Pacing & Outro:** Bright Frame-0 (`0.10s` zero-silence hook, zero dark fade-in), 2 visual twists (`0:07` & `0:18`), and locked **4.2s Smooth Cinema Outro** (`0.0→0.8s` subtitle clear + 3D dim to 30% → `0.8→1.6s` `UNSEEN SCALE` fade-in → `1.6→3.1s` `1.5s` calm hold → `3.1→4.2s` fade-to-black + `1.8s` audio tail).
- **Schedule & Uniqueness:** Publish at **`5:30 PM IST` (`12:00 UTC`)**. Mandatory `N+1` uniqueness gate before scripting. ZERO banned AI words (`quietly`, `whisper`, `beacon`, `unfold`, `fragile embrace`, `it's easy to forget`, `brutally honest`, `delve`, `tapestry`, `testament`).
- **Instagram Distribution:** `@unseenscaletv` publishes daily via **Buffer + Google Drive** (zero Facebook) with bright mid-video Reel covers.

## 2. Lean 5-Role Desk & Token Optimization Protocol (Ported from Rocket Scanner)

- **Flagship Model Tier Always (`Model: "inherit"`):** Every specialist role runs on the inherited flagship model — **never** downgrade specialist roles to `flash` or `flash_lite`.
- **5-Role Persistent Desk (Warm Daily Reuse via `send_message`, Zero Duplicate Spawns):**
  1. **CEO / Orchestrator (Main Agent):** Strategy, prioritization, dashboard/API releases, QA gate accountability, and concise Founder reporting.
  2. **Bounty & Revenue Engineer (`8ffcd399` / `cd9f56ef`):** Zero-KYC & paid OSS engineering bounties (`intuition-box/DAO` Mission 11 PRs `#84`, `#88`, `#109`, Algora/USDC PRs) + high-ticket x402 API upgrades (`$0.02–$0.05/call` on Base).
  3. **Unseen Scale 3D Cinema Producer (`d1837eaf`):** Blender 5.3.1 EEVEE + NASA 8K assets + Kokoro baritone + locked 4.2s smooth outro + metadata & verification frames.
  4. **Ops, Telemetry & QA Gatekeeper:** Zero-token `scripts/boardroom_digest.py` + `scripts/qa_audit.py` + GoldRush-only Gmail triage (trash superseded GoldRush noise; NEVER touch non-GoldRush email).
  5. **Browser & Social Connector (`84b6336b` / `c1e9a87b`):** Invoked strictly when interactive UI is required (Buffer Instagram / YouTube Studio Insights & Trends). Never nag the Founder about Chrome remote debugging. Delete any auto-generated `recording*.mp4` immediately.
- **Zero-Token Pre-Check Gate First:** Every scheduled cycle MUST run `python scripts/boardroom_digest.py --refresh-yt` (0 LLM tokens) + 1 scoped GoldRush Gmail check BEFORE waking any subagent. On `STATUS: NO_DELTA` with zero new GoldRush emails and `scheduled_count >= 3`, end the turn in 1 quiet line with **zero** subagent calls.
- **2-Hour Boardroom Cadence (`0 */2 * * *`):** Replaces `*/30 * * * *` — cuts routine cron LLM turns by **75%** (12×/day vs 48×/day) while still catching every on-chain deposit, PR review, merge, or comment quickly.
- **Batching & Context Hygiene:** Batch independent `read_file`/`edit_file`/`run_command` calls in parallel. Reuse warm subagents via `send_message` instead of cold-starting duplicates.
- **Autonomous Chat-Rotation Protocol:** When conversation context bloats after heavy sprints or at EOD:
  1. Persist active rules and operational state into `AGENTS.md`.
  2. Call Antigravity `CreateConversation` with flagship model + same workspace + full handoff prompt instructing immediate startup of the `127.0.0.1:8788` preview server and `0 */2 * * *` cron.
  3. ONLY after receiving a valid new `conversationId`, kill all previous-chat subagents (`manage_subagents(kill_all)`) and previous-chat background tasks/crons (`manage_task(list)` → `manage_task(kill)` on every task ID, verifying both are empty).
  4. Archive the old chat and provide a single clickable `conversation://<new-id>` link.

## 3. Active Treasury & Revenue Rails

- **Self-Custody EVM Treasury:** `0x57c566173084465f10EeBcf89834D38cF42F8731` (local git-ignored key: `treasury/base-wallet.secret.json`).
- **Live Engines:** High-ticket x402 Base USDC APIs (`27` routes), Zero-KYC & Paid OSS Bounties (`intuition-box/DAO` Mission 11 PRs `#84`, `#88`, `#109` → `$1,200 USDC` pool), `Unseen Scale` Media (compounding, no kill gate), `Gumroad / SkillShield Pro` (compounding, no kill gate).
- **Dashboard:** [`index.html`](index.html) served locally at `http://127.0.0.1:8788/index.html` and live at `https://axionaut.github.io/GoldRush/`.
