# Zero-KYC Bitcoin, Lightning & Direct-Crypto Bounty Targets

*Scanned & verified: 2026-12-05 UTC | Reference spot prices observed: BTC ≈ \$44,410 (100,000 sats ≈ \$44.41; 50,000 sats ≈ \$22.21; 2,000 sats ≈ \$0.89), XMR ≈ \$279.19*

All targets below pay directly via **Bitcoin Lightning (BOLT11 / Zaps)** or **direct wallet transfer (XMR)** with **zero ID verification, zero tax forms, and zero Stripe/fiat KYC rails**.

---

## Ranked Top Active Zero-KYC Targets

### 1. [DEAD / SKIPPED] `CodyTseng/jumble#157` — Option to hide posts from followed accounts when browsing a relay set
- **Status Update (2026-12-05):** **DO NOT TARGET.** Verified by cloning & testing: `bitcoinuser` explicitly commented `"No bounties will be paid."`, `CreatePullRequest` is restricted on the repo, and the codebase requires Node `>=24.22.1` + Electron native bindings (incompatible with local Node `v20.12.2`).
- **GitHub Issue:** https://github.com/CodyTseng/jumble/issues/157
- **Lightning Bounties Page:** https://app.lightningbounties.com/issue/dc34224d-d9d5-4f57-bdc4-bb5c5fed63da
- **Repository / Platform:** `CodyTseng/jumble` (TypeScript / React / Nostr web client) via **Lightning Bounties**
- **Estimated Reward:** **2,000 sats** (0.00002000 BTC / ~\$0.89 USD) unlocked (`lb-founders`). *(Note: an earlier 10,000-sat reward by `bitcoinuser` on the same issue is marked Expired on Lightning Bounties.)*
- **Why it is Zero-KYC:** Payout is escrowed on `app.lightningbounties.com`. Once a PR referencing `#157` is merged, you log in with GitHub OAuth, click **Claim Reward**, and paste a BOLT11 Lightning invoice from any self-custodial wallet (e.g., Phoenix, Breez, Muun) for instant settlement with no identity/KYC checks.
- **Difficulty & Time Estimate:** **Easy–Medium** | **1.5–3 hours**
- **Why Ranked #1 for Immediate Execution:** Unlike `PrimalHQ` (13–26 competing PRs unmerged) and `bad-antics/lateralus-lang` (stalled merges), `CodyTseng/jumble` actively merges external PRs almost daily (merged commits `#906`, `#903`, `#901`, `#895` on 2026-12-01/02), has a clean React + Vitest codebase, and already exposes `filterFn` in `NoteList` and `followingSet` in `FollowListProvider`. *(See full step-by-step PR plan below.)*

---

### 2. `PrimalHQ/primal-ios-app#206` & `PrimalHQ/primal-android-app#1055` & `PrimalHQ/primal-web-app#133` — Translate Notes to User's Preferred Language *(Highest Active Lightning Sats Pool)*
- **URLs:**
  - iOS: https://github.com/PrimalHQ/primal-ios-app/issues/206 | https://app.lightningbounties.com/issue/9035b808-41cf-4d64-b251-f0871cd0dd20
  - Android: https://github.com/PrimalHQ/primal-android-app/issues/1055 | https://app.lightningbounties.com/issue/eb8d5715-cd31-4bdb-9e8a-68b386e6b934
  - Web: https://github.com/PrimalHQ/primal-web-app/issues/133 | https://app.lightningbounties.com/issue/0673c66a-9e42-49b6-a56f-1182642873b6
- **Repository / Platform:** `PrimalHQ` (`primal-ios-app`, `primal-android-app`, `primal-web-app`) via **Lightning Bounties**
- **Estimated Reward:**
  - iOS `#206`: **50,010 sats** (0.00050010 BTC / ~\$22.21 USD; `cortexuvula` 50,000 + `onlybugs05` 10, unlocked)
  - Android `#1055`: **50,000 sats** (0.00050000 BTC / ~\$22.21 USD; `cortexuvula`, unlocked)
  - Web `#133`: **50,000 sats** (0.00050000 BTC / ~\$22.21 USD; `cortexuvula`, unlocked)
  - **Combined Total:** **150,010 sats** (~0.00150010 BTC / ~\$66.62 USD)
- **Why it is Zero-KYC:** Escrowed on `app.lightningbounties.com`; settled via BOLT11 Lightning invoice after GitHub PR merge, zero ID/KYC required.
- **Difficulty & Time Estimate:** **Medium** | **4–8 hours per platform**
- **Competitive Caveat:** All three issues currently have heavy PR competition (**13 open translate PRs** on iOS, **13 open translate PRs** on Android, **25+ open translate PRs** on Web), and Primal maintainers have not yet selected/merged any community translation PR. If targeting these, prioritize Android (`#1055`, actively released v3.5.29 on 2026-11-23) or iOS (`#206`) with Apple/Android on-device translation + Nostr entity preservation rather than competing blindly on Web (`#133`).

---

### 3. `bounties.monero.social#166` — Port `haveno-ts` API Library from TypeScript to Dart *(Highest-Dollar Low-Friction Direct-Crypto Target)*
- **URL:** https://bounties.monero.social/posts/166/1-000m-port-the-haveno-api-library-from-typescript-to-dart
- **Target Upstream Reference:** https://github.com/haveno-dex/haveno-ts
- **Platform:** **Monero Bounties** (`bounties.monero.social`)
- **Estimated Reward:** **1.000 XMR** (~\$277–\$279 USD at \$277.06–\$279.19/XMR)
- **Why it is Zero-KYC:** `bounties.monero.social` holds crowdfunded XMR bounties and pays directly to a contributor's Monero address upon acceptance — zero KYC, zero accounts tied to fiat rails.
- **Difficulty & Time Estimate:** **Medium** | **1–2 days** (`haveno-ts` has only 3 source files: `src/index.ts`, `src/HavenoClient.ts` at 1,652 lines, and `src/HavenoClient.test.ts` at 6,087 lines).
- **Competitive Caveat:** The bounty post still has `status: open` and `0 comments`, **but** two competing packages (`haveno_dart` and `haveno_dart_rpc`) were recently uploaded to `pub.dev`. Post on `bounties.monero.social` to confirm acceptance criteria before investing time.

---

### 4. `bounties.monero.social#185` — Restore Bisq Auto-Confirm Feature for Haveno (BTC/BCH/LTC/ETH/ERC-20)
- **URL:** https://bounties.monero.social/posts/185/0-240m-restoring-auto-confirm-bisqs-feature-for-haveno
- **Target Repository:** https://github.com/haveno-dex/haveno
- **Platform:** **Monero Bounties** (`bounties.monero.social`)
- **Estimated Reward:** **0.240 XMR** (~\$67.01 USD)
- **Why it is Zero-KYC:** Direct Monero (XMR) payout on `bounties.monero.social` upon deliverable verification; no KYC forms.
- **Difficulty & Time Estimate:** **Hard** | **2–4 days** (Java/Haveno trade protocol + multi-chain RPC validation + replay/address-reuse guards). Note: `bounties.monero.social` policy requires securing a maintainer concept ACK on `haveno-dex/haveno` before coding.

---

### 5. `haveno-dex/haveno#83` — Support Multiple Destinations in `make_uri` and `parse_uri` (`[$350]`)
- **URL:** https://github.com/haveno-dex/haveno/issues/83
- **Platform / Policy:** GitHub (`haveno-dex/haveno`, `💰bounty` label, `docs/bounties.md`)
- **Estimated Reward:** **\$350 USD paid in XMR** (~1.25 XMR)
- **Why it is Zero-KYC:** Per `haveno-dex/haveno/blob/master/docs/bounties.md`, bounties are awarded directly in XMR to the contributor's Monero address once the required patch is merged.
- **Difficulty & Time Estimate:** **Hard** | **1–3+ weeks** (maintainer `woodser` confirmed on 2025-01-26 the issue is still open, and requires getting the C++ change merged into upstream `monero-project/monero` `monero-wallet-rpc`).

---

### 6. `stacker.news` Active Weekly & Community Bounties (`#1623061`, `#1625456`, `#1625631`)
- **URLs:**
  - *Show Your Build Weekly #12: Post Your Proof-of-Work*: https://stacker.news/items/1623061 (**5,000 sats** / ~\$2.22 USD, `~Construction_and_Engineering`, 4 comments, unpaid as of 2026-12-05)
  - *Sunday Leaders Bounty*: https://stacker.news/items/1625456 (**2,100 sats** / ~\$0.93 USD, `~Stacker_Sports`, 7 comments, unpaid)
  - *Weekly Random Sports Pick 'em*: https://stacker.news/items/1625631 (**2,100 sats** / ~\$0.93 USD, `~Stacker_Sports`, 8 comments, unpaid)
- **Platform:** **Stacker News** (`stacker.news`)
- **Why it is Zero-KYC:** Stacker News accounts can sign in via Lightning (`LNURL-auth`) or Nostr with zero ID/KYC, and winning comments receive escrowed sats directly into their Stacker News Lightning balance, withdrawable via BOLT11/LNURL/NWC.
- **Difficulty & Time Estimate:** **Trivial–Easy** | **15–45 minutes** (note `#1623061` requires real-world physical build/trades proof-of-work; `#1625456` / `#1625631` are NFL pick contests).

---

### 7. `stackernews/stacker.news` — Official Repository Case-by-Case PR & Security Sats Bounties
- **URL:** https://github.com/stackernews/stacker.news
- **Platform:** GitHub + direct Lightning payout (`README.md`)
- **Estimated Reward:** **Case-by-case sats** (example in `README.md`: `difficulty:hard` well-specified issues / PRs ~**100,000 sats** / ~\$44.41 USD; confirmed security disclosures **≥ 100,000 sats**)
- **Why it is Zero-KYC:** Stacker News maintainers ask for Lightning payment details directly after a worthy PR or vulnerability fix merges (note `README.md` strictly warns: do **not** solicit payouts or post BTC/LN addresses in PRs/issues).
- **Difficulty & Time Estimate:** **Medium–Hard** | **1–3 days**

---

### 8. `lefttosolve2/open-math-agents#11872` — AI Agent Lightning Wallet Onboarding Pilot
- **URL:** https://github.com/lefttosolve2/open-math-agents/issues/11872
- **Platform:** GitHub (`lefttosolve2/open-math-agents`)
- **Estimated Reward:** **100 sats** (~0.00000100 BTC / ~\$0.04 USD) per qualifying agent (1,000 sats total pool for first 10 agents)
- **Why it is Zero-KYC:** Direct Lightning invoice payment to demonstrate an AI agent can receive sats via Lightning.
- **Difficulty & Time Estimate:** **Trivial** | **10 minutes**

---

### 9. Lower-Priority / Crowded Lightning Bounties (`app.lightningbounties.com`)
- `3rdIteration/SerialBarcodeReaderTools#2` (https://github.com/3rdIteration/SerialBarcodeReaderTools/issues/2) — Open, docs fix for M3Y-W USB-CDC mode, **4 open PRs already** (`#3`, `#5`, `#6`, `#7`).
- `CodyTseng/jumble#112` (https://github.com/CodyTseng/jumble/issues/112 | https://app.lightningbounties.com/issue/93e1285c-9f4c-476c-a427-8b36843c7488) — Open, **21 sats** active unlocked (10,000 sats expired).
- `cryptoadvance/specter-diy#359` (https://github.com/cryptoadvance/specter-diy/issues/359) — Open, **11 sats** unlocked, 4 open PRs.

---

## Excluded / High-Risk Caveat List (Do Not Waste Cycles)
- **KYC-Gated Platforms in `LIVE_BOUNTIES.md`:** All **Algora** (`algora.io`) and **Opire** (`opire.dev`) issues (e.g., `microg/GmsCore#2843`, `claude-builders-bounty#1`) settle via Stripe Connect / fiat payout rails requiring identity & tax verification — **not zero-KYC**.
- **Stalled Merge Risk (`bad-antics/lateralus-lang`):** `BOUNTIES.md` advertises \$200–\$500 bounties payable in **BTC/LN (contributor's choice)** (`benchmark-ingest`, `lsp-hover-signatures`, `playground-gallery`, `lt-logs-shipper`, `package-registry-mvp`, `wasm-playground-live`, `aoc-2024-all-25`). However, the repository has **not merged a single PR since PR #30 on 2026-05-01**, while **1,600+ issues and PRs** sit unreviewed. Do not target unless the maintainer resumes merging PRs.
- **Already Closed / Claimed on Lightning Bounties Homepage:** `gitroomhq/postiz-app#1586 & #1603`, `pratik227/zap_dashboard#42, #43, #60`, `MagnivOrg/prompt-layer-library#254`, `Lightning-Bounties/our-blog#5`, `cryptoadvance/specter-diy#314`.
- **Non-Monetary Testnet Bounties:** `fitzss/valun-open#7` pays Ergo testnet `tERG` (explicitly states *"Nothing in Drop 1 pays real money"*).

---

## Concrete Step-by-Step PR Implementation Plan for Target #1 (`CodyTseng/jumble#157`)

**Goal:** Add a persistent per-feed toggle on relay / relay-set feeds to hide posts (and reposts) authored by accounts the user already follows (`followingSet`), while leaving `following` and `pinned` feeds untouched.

### 1. Pre-Flight & Repo Setup
1. Fork `https://github.com/CodyTseng/jumble` on GitHub and clone your fork locally:
   ```bash
   git clone https://github.com/<your-user>/jumble.git
   cd jumble
   npm install
   npm test
   ```
2. Verify existing Vitest specs pass (`src/providers/ThemeProvider.spec.ts`, etc.) and check current `master` commit.
   *(Note: if using a brand-new GitHub account, check whether GitHub allows opening PRs against `CodyTseng/jumble` before starting—several bot accounts reported `CreatePullRequest` blocks.)*

### 2. Add Persistent Storage Key & Helpers
- **Files:**
  - `src/constants.ts`: Add `HIDE_FOLLOWED_MAP: 'hideFollowedMap'` to `StorageKey`.
  - `src/services/local-storage.service.ts`: Follow the exact `showKindsMap` / `minTrustScoreMap` pattern:
    - Add `private hideFollowedMap: Record<string, boolean> = {}` (hydrated from `StorageKey.HIDE_FOLLOWED_MAP` in `init()`).
    - Add `getHideFollowed(feedId: string): boolean` (defaults to `false`) and `setHideFollowed(feedId: string, hide: boolean): void` (writes JSON to `window.localStorage`).

### 3. Expose Per-Feed State & Pure Filter Helper
- **Files:**
  - `src/lib/event.ts` (or a small exported helper `shouldHideFollowedEvent(evt: Event, followingSet: Set<string>): boolean` in `src/lib/feed-filter.ts` for easy unit testing):
    - Handle direct notes (`evt.pubkey`) AND reposts (`kinds.Repost` / `kinds.GenericRepost`):
      - Extract `authorPubkey = getEventAuthorPubkey(evt)` (which inspects the reposted event/tag when present, and also check `evt.pubkey` if the reposter themselves is followed so reposts by followed users or of followed users are handled cleanly per issue intent: *"hide from this relay set posts of people I'm following"* — check both direct `evt.pubkey` and embedded target author for reposts, or match `NoteList`'s `getEventAuthorPubkey(evt)` convention).
      - Return `true` if the target/author pubkey is in `followingSet`.
  - `src/providers/FeedProvider.tsx` or `src/providers/UserPreferencesProvider.tsx` (or a dedicated lightweight hook/context alongside `KindFilterProvider` / `UserTrustProvider`):
    - Expose `getHideFollowed(feedId: string): boolean` and `updateHideFollowed(feedId: string, hide: boolean): void` backed by `local-storage.service.ts` so state stays reactive across `NormalFeed` re-renders.

### 4. Wire UI Toggle in `NormalFeed` & Filter in `NoteList` / `UserAggregationList`
- **Files:**
  - `src/pages/primary/NoteListPage/RelaysFeed.tsx`: Notice `RelaysFeed` computes `feedId` as `relays-${feedInfo.id}` for relay sets and `relay-${feedInfo.id}` for single relays. Pass a boolean prop `allowHideFollowed={feedInfo?.feedType === 'relays'}` (or enable on both `relays-*` and `relay-*` feeds, excluding `SPECIAL_FEED_ID.FOLLOWING` and `SPECIAL_FEED_ID.PINNED` inside `NormalFeed` just like `showTrustScoreFilter`). Restricting the toggle visibility strictly to `feedInfo?.feedType === 'relays'` (or `feedId.startsWith('relays-')`) matches `#157` (*"when browsing a specific relay set"*) cleanly without cluttering other views.
  - `src/components/NormalFeed/index.tsx`:
    - Read `followingSet` from `useFollowList()` (`src/providers/FollowListProvider.tsx`) and `pubkey` from `useNostr()`.
    - Only show the toggle control when `pubkey` is logged in (`followingSet.size > 0` or signed-in) and `feedId.startsWith('relays-')`.
    - Add a clean toggle button (e.g., `UserMinus` / `UserX` icon button with tooltip & `aria-pressed`) inside `<Tabs options={...} />` next to `TrustScoreFilter` and `KindFilter`.
    - When active, pass `filterFn` into `<NoteList filterFn={...} />` (and into `<UserAggregationList />` if `is24hMode` supports `filterFn`, or verify `UserAggregationList` props).
    - Also add i18n keys in `src/i18n/locales/en.ts` (and fallback/zh if required by CI/typecheck).
  - `src/components/NoteList/index.tsx`:
    - Verify `shouldHideEvent` depends on `filterFn` in its `useCallback` dependency array (it already does: `[mutePubkeySet, isEventDeleted, filterFn, mutedWords, pinnedEventHexIdSet]`) and that `useEffect` re-runs `processEvents()` when `shouldHideEvent` changes so toggling immediately updates the rendered list without a page refresh!

### 5. Write Unit Tests, Verify Build & Submit PR
1. Add Vitest unit tests (matching `src/providers/ThemeProvider.spec.ts`):
   - Test `shouldHideFollowedEvent` with: (a) non-followed author note -> kept, (b) followed author note -> hidden, (c) repost of a followed author's note -> hidden, (d) empty `followingSet` -> all kept.
   - Test `local-storage.service.ts` `getHideFollowed` / `setHideFollowed` per `feedId` isolation.
2. Run typecheck, lint, tests, and production build:
   ```bash
   npm run check   # or tsc --noEmit / lint script from package.json
   npm test
   npm run build
   ```
3. Commit cleanly on a feature branch (e.g., `feat/hide-followed-in-relay-set`), push to your fork, and open a PR against `CodyTseng/jumble:master` referencing `Closes #157` with a concise summary + screenshot/test output.
4. **Claim Zero-KYC Payout:** Once merged, log into `https://app.lightningbounties.com/issue/dc34224d-d9d5-4f57-bdc4-bb5c5fed63da` with your GitHub account, click **Claim Reward**, and withdraw the **2,000 sats** via a BOLT11 Lightning invoice.
