# ContextGuard implementation status

Updated: 2026-12-07. Specifications: `docs/implementation_plan.md` and `docs/codex_implementation_prompt.md`.

Work proceeds in phase order. A phase is complete only after its acceptance criteria have been verified; local checks do not substitute for a deployed-site check.

## Remaining edge-branch live verification (`4.8.0` on `contextguard-dev.atlassian.net`) — 2026-12-07

Executed bounded live verification of remaining Phase 2/3 edge branches against **development `4.8.0`** using isolated temporary test data in project `PAY` (`Edge Verification v0.1`, ID `10034`, `PAY-113`–`PAY-117`) and space `SD` (`ContextGuard Stale Verification Page`, `3571714`), leaving `Atlas Payments v4.2`, `PAY-1`, and `PAY-2` completely untouched and deleting all temporary test data and snapshots afterwards.

- **Scenario 1 — Confluence page cap (`5`):** `PAY-113` (`3571714`, `999999999`, `229636`, `229702`, `229676`) and `PAY-114` (`229689`, `229477`) referenced `7` unique same-site Confluence pages. Clicking **`Collect referenced Confluence pages`** attempted `5` targets (`4` collected + `999999999` failed) and left `229689` and `229477` as **`not-collected`** (`limit-reached` / `per-release page cap reached`), reported as `not-evaluated` in `Requirements staleness check` (`4 evaluated · 3 not evaluated (cap: 5 referenced pages)`), `ConfidenceHeader` (`Unavailable evidence`: `Confluence (partial): Only the first 4 collected Confluence pages were inspected; 2 additional referenced pages exceeded the cap.`), and `ContextMap` (`Uncollected or unavailable referenced pages`), with `0` false staleness deductions.
- **Scenario 2 — Stale Confluence requirement (`doneChange`):** `PAY-113` was transitioned to `Done` (`10:51`) before page `3571714` was updated to v2 (`10:52`, `2026-12-07T10:52:20.862Z` > `2026-12-07T10:51:42.136+0000`). Triggered **`Stale requirement page: ContextGuard Stale Verification Page (3571714)`** (`medium`, `−5 pts`) with Jira (`PAY-113`) and Confluence (`3571714`) evidence links, lowering `ConfidenceHeader` from `70 / 100` to `65 / 100` (`Base 100 − 35 total deductions`).
- **Scenario 3 — Linked Jira blockers & deduplication:** Reciprocal links (`PAY-113 is blocked by PAY-114` / `PAY-114 blocks PAY-113`) deduplicated into **1** critical finding (**`Unresolved linked blocker: PAY-114 blocks PAY-113`**, `−25 pts`). Resolved in-release blocker `PAY-115 is blocked by PAY-113` (`Done`, resolved) produced **no** blocker finding. Outside-release blocker `PAY-113 -> PAY-117` (`PAY-117` had no Fix Version) became **`not-evaluated`** (`Linked blocker PAY-117 is outside the collected release context.`).
- **Scenario 4 — Acceptance-criteria variants:** `PAY-113` (adequate `>= 20`-char `Acceptance criteria` section) produced **no** finding; `PAY-114` (`Too short.`, `10` chars under separate `## Acceptance criteria`, moved away from links in a follow-up check) produced **`Insufficient acceptance criteria: PAY-114`** (`−5 pts`, `too short (10 characters; minimum 20)`); `PAY-115` (`TBD`) produced **`Insufficient acceptance criteria: PAY-115`** (`−5 pts`, `contains only placeholder text ("TBD")`); `PAY-116` (Divider + Status lozenge `PARTIAL`) was marked **`not-evaluated`** (`Jira description was only partially inspected; acceptance criteria completeness is unconfirmed.`). _(Initial `PAY-114` pass placed Confluence URLs inside the AC section, pushing section text over `20` chars; moving links under `## References` verified the `< 20`-char path.)_
- **Scenario 5 — Confluence failure (`not-found-or-inaccessible`):** Page `999999999` produced no false staleness finding/deduction and rendered cleanly as `Unavailable (not-found-or-inaccessible)` in `ContextMap` and **`not-evaluated`** in `Requirements staleness check` and `ConfidenceHeader`.
- **Scenario 6 — Snapshot regression after aggregation:** Saving (`4` issues), viewing (`4` saved issues, Jira blocker check only — no Confluence content/staleness exposed), comparing (`0 added · 0 no longer in this release · 0 changed · 4 unchanged`, `"No matching blockers on either side."` since snapshot checks evaluate issue label/resolution fields rather than linked-blocker edges), and deleting snapshots succeeded after Confluence aggregation.
- **Cleanup & Forge logs:** Deleted `PAY-113`–`PAY-117`, Fix Version `Edge Verification v0.1`, and Confluence page `3571714`; confirmed `PAY` returned to only `Atlas Payments v4.2` (`PAY-1`, `PAY-2`, `65 / 100`, `0` snapshots). Browser console/network had `0` ContextGuard errors (`HTTP 200`), and `forge logs --environment development --since 15m` returned `0` runtime error lines.
- **Remaining mocked-only / unverified live:** `> 90`-day page age branch (existing dev site pages were `~34` days old), Confluence `403 denied` / malformed / missing-timestamp metadata branches, empty-deduction copy (`No deductions from evaluated risk rules.`), not-evaluated-only partial banner, `0–100` score clamping, Jira permission-denied / multi-page pagination / error states, and snapshot-to-snapshot compare on `4.8.0`.

## `ConfidenceHeader` partial-assessment & deduction wording fix deployed and live-verified — 2026-12-07 (development 4.8.0)

Committed locally in `293a96d` (`fix(ui): clarify partial assessment and deduction wording`), verified with `npm run check` (`39` test files, `638` tests passed, `272` Vite modules) and `forge lint`, built (`npm run build`, `272` modules), and deployed to `development` as **4.8.0** (`forge deploy --environment development`, installation `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3` on `contextguard-dev.atlassian.net` confirmed `major 4 (Latest), Up-to-date`, `Jira (Required), Confluence`). No `manifest.yml` changes and no unexpected consent or permission prompts occurred.

**Bounded live verification (2026-12-07, `contextguard-dev.atlassian.net`, project `PAY`, release `Atlas Payments v4.2`, bundle `1d9dee52-e563-419f-b7c2-b7067a2ec360` / `assets/index-wXfuggty.js`):**

- **Pre-collection state (`10:33:42`):** Initial empty state rendered `Choose a release to get started` (dropdown contained only `Atlas Payments v4.2 · Unreleased`). Selecting `Atlas Payments v4.2` loaded `PAY-1` and `PAY-2` (`2 visible issues loaded · 1 page retrieved`). `ConfidenceHeader` displayed **`Partial assessment: derived only from the collected context. Some sources remain unavailable and some items could not be evaluated.`** alongside **`Release confidence: 65 / 100`** (`−25` `PAY-1` blocker, `−5` `PAY-1` AC, `−5` `PAY-2` AC), **Unavailable evidence** (`Confluence (unavailable)`, `Bitbucket (unavailable)`, `Teamwork Graph (unavailable)`), and **Not-evaluated items** (`Confluence page 229702 (stale-requirement): Referenced Confluence page has not been collected yet.`).
- **Post-collection state (`10:34:01`, after clicking `Collect referenced Confluence pages`):**
  - Partial-assessment banner updated verbatim to: **`Partial assessment: derived only from the collected context. Some sources remain unavailable.`** (reflecting that `Bitbucket` and `Teamwork Graph` remain unavailable while no Confluence items remain unevaluated).
  - **Not-evaluated items** kept **`All active risk rules had complete evidence for the collected context.`**; **Unavailable evidence** removed `Confluence` while retaining `Bitbucket (unavailable)` and `Teamwork Graph (unavailable)`.
  - **`Release confidence: 65 / 100`**, itemised deductions (`−25`, `−5`, `−5`), `Requirements staleness check` (`1 evaluated · 0 not evaluated`, `No stale requirement pages detected within the 90-day or post-completion policy.`), `Release blocker check`, `Acceptance criteria check`, and `Release context map` (`Template - Decision documentation`, v1, `Classification unverified`, `Referenced by PAY-1`) remained accurate.
- **Zero-deduction release check:** Not observable read-only in `PAY` because `Atlas Payments v4.2` (`−35` deductions) is the only release in `PAY`; `"No deductions from evaluated risk rules."` remains verified locally via Vitest (`tests/frontend/ConfidenceHeader.test.tsx`, `tests/frontend/App.test.tsx`).
- **Regressions, reset states, & logs (`10:34:17`–`10:35:15`):** On-demand **`Collect selected page`** (`PAY-1 → 229702`, v1 `unsupported-node`), `Release snapshots` (`Show saved snapshots` → `Save snapshot` → `View` → `Compare with current` → `Delete` + `Confirm delete`, storage left empty), **`Refresh issues`** (reverted to the combined pre-collection partial-assessment banner and `229702` `not-evaluated` item), and **`Refresh release list`** (`Choose a release to get started`) all passed. Zero ContextGuard browser/network errors (`HTTP 200` on bridge calls and `assets/index-wXfuggty.js`) and `0` lines in `forge logs --environment development --since 15m`; no permission-denied or error banners occurred unexpectedly.
- **Still mocked-only / unverified live:** Empty-deduction UI copy (`No deductions from evaluated risk rules.`), not-evaluated-only partial-assessment copy, Jira-only complete-evidence wording without Confluence references, permission-denied/error states, cap-limited (`> 5`) Confluence pages, stale-requirement matches, linked Jira blockers, passing/short acceptance criteria, score clamping at `0`, and multi-page Jira pagination.

## `ConfidenceHeader` empty-state wording fix deployed and live-verified — 2026-12-07 (development 4.7.0)

Committed locally in `a229691` (`fix(ui): clarify confidence header evidence wording`), verified with `npm run check` (`39` test files, `637` tests passed, `272` Vite modules) and `forge lint`, built (`npm run build`, `272` modules), and deployed to `development` as **4.7.0** (`forge deploy --environment development`, installation `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3` on `contextguard-dev.atlassian.net` confirmed `major 4 (Latest), Up-to-date`, `Jira (Required), Confluence`). No `manifest.yml` changes and no unexpected consent or permission prompts occurred.

**Bounded live verification (2026-12-07, `contextguard-dev.atlassian.net`, project `PAY`, release `Atlas Payments v4.2`, bundle `c4870258-60b3-4401-85f5-638f7771211f` / `assets/index-_1NL0fTu.js`):**

- **Pre-collection state (`10:20:45`):** Initial empty state rendered `Choose a release to get started`. Selecting `Atlas Payments v4.2 · Unreleased` loaded `PAY-1` and `PAY-2` (`2 visible issues loaded · 1 page retrieved`). `ConfidenceHeader` showed **`Release confidence: 65 / 100`** (`Base 100 − 35 total deductions = 65`), **Unavailable evidence** (`Confluence (unavailable)`, `Bitbucket (unavailable)`, `Teamwork Graph (unavailable)`), and **Not-evaluated items** (`1 item could not be evaluated due to missing, partial, or external evidence`: **`Confluence page 229702 (stale-requirement): Referenced Confluence page has not been collected yet.`**). `Requirements staleness check` showed `0 evaluated · 1 not evaluated (cap: 5 referenced pages)`.
- **Post-collection `ConfidenceHeader` fix (`10:21:03`, after clicking `Collect referenced Confluence pages`):**
  - **Not-evaluated items** updated verbatim to: **`All active risk rules had complete evidence for the collected context.`** (`"All active Jira rules..."` is removed.)
  - **Unavailable evidence** removed `Confluence` while keeping **`Bitbucket (unavailable)`** and **`Teamwork Graph (unavailable)`** alongside the `Partial assessment` banner, ensuring complete coverage is not implied while those sources remain unavailable.
  - **`Release confidence: 65 / 100`**, itemised deductions (`PAY-1` blocker `−25`, `PAY-1` AC `−5`, `PAY-2` AC `−5`), `Requirements staleness check` (`1 evaluated · 0 not evaluated`, `No stale requirement pages detected within the 90-day or post-completion policy.`), and `Release context map` (`Template - Decision documentation`, v1, `Classification unverified`, `Referenced by PAY-1`) remained accurate.
- **Regressions, loading/empty/reset states, & logs (`10:21:28`–`10:22:17`):**
  - `Release blocker check` (`PAY-1` critical), `Acceptance criteria check` (`PAY-1` & `PAY-2` `RiskCard`s), and on-demand **`Collect selected page`** (`PAY-1 → 229702`, showing `"Collecting selected page…"` loading state then v1 `unsupported-node`) succeeded.
  - `Release snapshots`: `Show saved snapshots` (`No saved snapshots for this release.`) → `Save snapshot` (`2 issues`) → `View` → `Compare with current` (`0 added · 0 no longer in this release · 0 changed · 2 unchanged`, `Still blockers: PAY-1`) → `Delete` + `Confirm delete` (`Snapshot deleted.`, leaving storage empty).
  - `Refresh issues` reset Confluence collection back to `0 evaluated · 1 not evaluated` and restored `Confluence page 229702 (stale-requirement)` under **Not-evaluated items**; `Refresh release list` returned to `Choose a release to get started`.
  - Zero ContextGuard console/network errors (`HTTP 200` on bridge calls and `index-_1NL0fTu.js`) and `0` lines in `forge logs --environment development --since 15m`; no permission-denied or error banners triggered unexpectedly.
- **Still mocked-only / unverified live:** Jira-only empty-state wording without Confluence references, permission-denied/error states (`ConfidenceHeader` empty/error/denied UI branches covered in Vitest), cap-limited (`> 5`) Confluence pages, stale-requirement matches, linked Jira blockers, passing/short acceptance criteria, score clamping at `0`, and multi-page Jira pagination. Note: the separate `Partial assessment: derived only from retrieved visible Jira issues...` banner and `No deductions from evaluated Jira rules.` empty-deduction message remain unchanged in `ConfidenceHeader`.

## Bounded Confluence aggregation & `staleRequirements` deployed and live-verified — 2026-12-07 (development 4.6.0)

Committed locally in `5d5b986` (feature) and `cc5e7c3` (Vitest `maxWorkers: 2` stabilization), built (`npm run build`, 272 modules), and deployed to `development` as **4.6.0** (`forge deploy --environment development`, `forge lint` clean, installation `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3` on `contextguard-dev.atlassian.net` verified `major 4 (Latest), Up-to-date`, `Jira (Required), Confluence`). No unexpected permission or consent prompts appeared.

**Bounded live verification (2026-12-07, `contextguard-dev.atlassian.net`, project `PAY`, release `Atlas Payments v4.2`):**

- **Fresh load & release selection (`09:56:10`):** Loaded ContextGuard Dev (`a25c5b0a-3c11-4e4b-8be5-ba2df937a9ca`) with `Choose a release to get started`. Selecting `Atlas Payments v4.2 · Unreleased` loaded `PAY-1` and `PAY-2` (`2 visible issues loaded · 1 page retrieved`).
- **Pre-collection state (`ConfidenceHeader` & `Requirements staleness check`):**
  - `ConfidenceHeader` showed **`Release confidence: 65 / 100`** (`Base 100 − 35 total deductions = 65`), **Unavailable evidence** listing `Confluence`, `Bitbucket`, and `Teamwork Graph`, and **Not-evaluated items** (`1 item could not be evaluated`): **`Confluence page 229702 (stale-requirement): Referenced Confluence page has not been collected yet.`**
  - `Requirements staleness check` showed `0 evaluated · 1 not evaluated (cap: 5 referenced pages)` with **`Collect referenced Confluence pages`** and the uncollected `229702` disclosure.
  - `Release context map` showed Confluence `Not requested in this grouped view`.
- **Post-collection state (`09:56:43`, after clicking `Collect referenced Confluence pages` once):**
  - Button updated to **`Refresh referenced Confluence pages`**; `Requirements staleness check` updated to **`1 evaluated · 0 not evaluated (cap: 5 referenced pages)`** and **`No stale requirement pages detected within the 90-day or post-completion policy.`** (page `229702` last modified `2026-11-03`, `~34` days prior, referenced by `To Do` issue `PAY-1`).
  - `Release context map` (`Confluence pages, decisions and requirements`) showed **`Collected visible context · Collected 07/12/2026, 09:56:43`** with clickable **`Template - Decision documentation`** (`Version 1 · Modified 03/11/2026, 23:36:00 · Classification unverified · Referenced by PAY-1`).
  - `ConfidenceHeader` removed `Confluence` from **Unavailable evidence** (leaving `Bitbucket` and `Teamwork Graph`), kept **`Release confidence: 65 / 100`** (`−25` `PAY-1` blocker, `−5` `PAY-1` AC, `−5` `PAY-2` AC), and cleared the pre-collection `229702` item from **Not-evaluated items**.
- **Regression & reset checks (`09:57:00`–`09:57:46`):**
  - `Release blocker check` (`PAY-1` critical), `Acceptance criteria check` (`PAY-1` & `PAY-2` `RiskCard`s), and on-demand **`Collect selected page`** (`PAY-1 → 229702`, v1, `unsupported-node`, `0` labels, `1` version) all worked.
  - `Release snapshots`: `Show saved snapshots` → `Save snapshot` (`2` issues) → `View` (`PAY-1 (as of the snapshot)`) → `Compare with current` (`0 added · 0 no longer in this release · 0 changed · 2 unchanged`) → `Delete` + `Confirm delete` (`Snapshot deleted.`, storage left empty).
  - `Refresh issues` (`09:57:46`) cleanly reset Confluence aggregation back to `Collect referenced Confluence pages` (`0 evaluated · 1 not evaluated`); `Refresh release list` returned to `Choose a release to get started`.
- **Console, network, & Forge logs:** `0` ContextGuard-attributable browser errors; all Forge bridge calls returned HTTP `200`; `forge logs --environment development --since 15m` returned `0` lines.
- **Still mocked-only / unverified live:** Cap-limited releases (`> 5` unique referenced Confluence pages), stale-requirement findings (`> 90` days unmodified or modified after a referencing `Done` issue's `updatedAt`), denied/404/failed/metadata-unavailable Confluence pages (`Uncollected or unavailable referenced pages`), linked Jira blockers (`blocks` / `is blocked by`), passing/short acceptance criteria, score clamping at `0`, permission-denied/empty-release/multi-page/error states, and snapshot-to-snapshot compare on `4.6.0`.

## Bounded Confluence release-page aggregation & `staleRequirements` rule implemented locally — 2026-12-05 (superseded by 4.6.0 deploy above)

**Implemented and verified locally only; NOT deployed and NOT live-verified.** Built on top of development `4.5.0` using only the already-approved `read:page:confluence` scope, without modifying `manifest.yml`:

- **Bounded aggregation (`jira.collector.ts`, `confluence.collector.ts`, `context.resolver.ts`, `src/index.ts`):** `getReleaseConfluencePages` re-validates project access, release scope, and `serverInfo` trusted origin, scans up to `2` Jira pages (`MAX_JIRA_PAGES_FOR_CONFLUENCE`), deduplicates same-site Confluence page references deterministically by `pageId`, enforces `RELEASE_CONFLUENCE_PAGE_CAP = 5` (typical `<= 15`, max `25` Confluence GETs), stops early on `not-connected` / `authentication-required` / `rate-limited`, and records excess pages as `not-collected` (`limit-reached`).
- **`ReleaseContext` & `ContextMap` (`releaseContext.ts`, `ContextMap.tsx`, `useReleaseConfluence.ts`, `App.tsx`):** `toConfluenceSourceResult` populates `ReleaseContext.sources.confluence` and `pages` while retaining `pageStates`; explicit UI button **Collect referenced Confluence pages** triggers bounded collection without automatic crawling, and `ContextMap` displays collected pages alongside cap-limited, denied, and failed pages.
- **`staleRequirements` (`src/shared/risk/staleRequirements.ts`, `engine.ts`):** evaluates collected pages against a `90`-day freshness threshold (`STALE_PAGE_AGE_DAYS = 90`) and post-`Done`-issue modification checks (`medium`, `−5` pts), while keeping cap-limited, denied, failed, unrequested, and missing-metadata pages explicitly `not-evaluated`.

## Phase 3 deterministic risk-engine increment deployed and live-verified — 2026-12-05 (development 4.5.0)

Committed locally in `a8848f3` (implementation/tests) and `b3c221f` (docs), then built (`npm run build`, 270 modules) and deployed to `development` as **4.5.0** (`forge deploy --environment development`, `forge lint` clean, installation `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3` on `contextguard-dev.atlassian.net` verified `major 4 (Latest), Up-to-date`, `Jira (Required), Confluence`).

**Bounded live verification (2026-12-05, `contextguard-dev.atlassian.net`, project `PAY`, release `Atlas Payments v4.2`):**

- **App load & navigation:** Opened `PAY` board → **ContextGuard Dev** tab; Forge iframe loaded cleanly with `Choose a release to get started`. (Direct `/jira/software/projects/PAY/boards` returned Jira's 404 host route; space navigation path worked.)
- **Release discovery & issues (`20:43:53`, refreshed at `20:46:23`):** `Atlas Payments v4.2 · Unreleased` loaded `2 visible issues loaded · 1 page retrieved`: `PAY-1` (`Implement instant refund validation`, `To Do`, `release-blocker`, `Unresolved`) and `PAY-2` (`Review refund processing requirements`, `To Do`, `No labels`, `Unresolved`).
- **`ConfidenceHeader` & scoring:** Rendered **`Release confidence: 65 / 100`**, formula `Base 100 − 35 total deductions = 65`, partial-assessment disclosure, **Itemised deductions** (`Unresolved release blocker: PAY-1 (critical) −25`, `Missing acceptance criteria: PAY-1 (medium) −5`, `Missing acceptance criteria: PAY-2 (medium) −5`), **Unavailable evidence** (`Confluence`, `Bitbucket`, `Teamwork Graph`), and **Not-evaluated items** (`All active Jira rules had complete evidence for retrieved issues.`).
- **`BlockerFindings` & `RiskCard`:** `Release blocker check` showed `2 evaluated · 0 not evaluated · 2 retrieved visible issues` with `Unresolved release blocker: PAY-1`. `Acceptance criteria check` showed `Acceptance criteria: 2 evaluated · 0 not evaluated (2 retrieved visible issues)` and two `RiskCard` items (`Missing acceptance criteria: PAY-1` and `PAY-2`, `−5 pts` each).
- **Extended Jira context, `ContextMap`, & on-demand Confluence (`20:44:43`):** Both `PAY-1` and `PAY-2` showed reporter/assignee/participants, fix version, and `Issue links: No issue links in collected field.` (`Parent: Unavailable (missing)`). Clicking **Collect selected page** on `PAY-1 → 229702` returned `229702 · Template - Decision documentation`, version `1`, partial page text (`unsupported-node`), `0` labels, and `1` version entry.
- **Snapshots & refresh regression (cleaned up):** `Show saved snapshots` (`No saved snapshots for this release.`) → `Save snapshot` (`20:45:31`, 2 issues, expires `05/03/2027`) → `View` (blocker `PAY-1 (as of the snapshot)`) → `Compare with current` (`20:45:45`, `0 added · 0 no longer in this release · 0 changed · 2 unchanged`, `Still blockers: PAY-1`) → `Delete` + `Confirm delete` (`Snapshot deleted.`, restored `No saved snapshots for this release.`). `Refresh issues` updated timestamps cleanly; `Refresh release list` reset selection to `Choose a release to get started`.
- **Console / network:** `0` ContextGuard-attributable errors; all Forge bridge mutations returned HTTP `200` (only unrelated Jira host 404/telemetry warnings observed).
- **Still mocked-only / unverified live:** Explicit Jira `blocks` / `is blocked by` linked-blocker findings and `Linked blockers not evaluated` disclosures (`PAY-1` and `PAY-2` had no issue links), populated `Not-evaluated items`, passing or short/placeholder `insufficient-acceptance-criteria` findings, score clamping at `0`, permission-denied/error/empty-release/multi-page states, restricted-issue snapshot filtering, and snapshot-to-snapshot compare on `4.5.0`.

## Scale live checks on development 4.4.0 — 2026-11-12 (provisional; cleanup completed)

The visibility-search pagination fix (`9ba343d`) was deployed to development as **4.4.0**. With Jira's migration warning still showing, each step approved separately and run once:

- **View of existing snapshot A** (20:57:23): opened; 100 saved issues displayed, none hidden; partial note present.
- **Compare A with current data:** 100 unchanged, nothing added or changed; current result partial after two pages; removals explicitly not reported.
- **Compare A with B** (B saved 21:33:41 after the user removed the version from PAY-3 to PAY-12): both partial; **10 added (PAY-103 to PAY-112), 0 changed, 90 unchanged**; removals suppressed, with a separate count of 10 earlier-snapshot issues not in the later one; both save times shown and "Neither is current Jira data."
- **Partial** means completeness was not established within the two-page budget. A release of exactly 100 issues **may** be partial when Jira offers a continuation after the second page; 100 issues with a final second page are complete (pinned by tests).
- **Observed, not inferred:** the page results above. Server-side batching and paging of visibility searches are not visible from the browser and are not established. The original 4.3.0 view failure's cause remains unconfirmed.
- **Not verified live:** a removal listed because the later side was complete; a restricted issue.
- **Cleanup completed the same day** (it was pending when these checks were first recorded): snapshots B and A deleted, after which the list showed no snapshots for CG Scale Test; Jira's permanent bulk deletion of the 110 test issues PAY-3 to PAY-112 completed with no failures shown; CG Scale Test, verified empty on its own version page, was deleted ("CG Scale Test deleted"). Follow-up searches showed 0 `cg-scale-test` issues and only PAY-1 and PAY-2 in PAY; Atlas Payments v4.2 remains Unreleased. A first bulk-delete attempt was refused for an unknown reason; the later attempt succeeded after current permissions were verified. Search-based checks keep the migration-warning caveat. Cleanup does not restore Jira's history: PAY-2's labels were edited in the earlier label tests (the `snapshot-pair-test` add and remove are recorded in its history; the `snapshot-compare-test` add and remove were made, but their History entries were not directly checked). See [scale-test cleanup](docs/RELEASE_SNAPSHOTS.md#scale-test-cleanup--2026-11-12-completed).
- **Phase 2 remains incomplete.**

## Visibility-search pagination fix implemented locally — 2026-11-12

**Implemented and verified locally** (later deployed as 4.4.0; see above). See [scale live check and visibility-search pagination](docs/RELEASE_SNAPSHOTS.md#scale-live-check-and-visibility-search-pagination-pass-1).

- **Live finding (provisional, Jira migration warning active):** with 110 test issues (PAY-3 to PAY-112) in the unreleased version CG Scale Test, snapshot A saved as 100 issues (partial) at 20:57:23, but **viewing it failed closed** with "Jira could not confirm which saved issues you can still see." No content was exposed. Suspected cause, not established: Jira returned the 100 IDs over more than one page, which the ID-only search could not follow. Snapshot A and the test data remain in place.
- **Fix:** `searchIds` takes an optional continuation token, sent back unchanged; `visibleIssueIds` follows tokens within each batch of at most 100 IDs, de-duplicates, treats unreturned IDs as not visible after a complete result, and fails closed on malformed or foreign IDs, invalid `isLast`, invalid, missing or repeated tokens (including A → B → A cycles), and a **10-request safety budget per batch** (not a guarantee that all valid sequences fit). Strict completeness is unchanged.
- **Request bounds:** view 4 to 13, compare with current at most 15, snapshot to snapshot at most 23 Jira requests; unchanged when Jira answers in one page.
- Two existing tests changed behaviour as approved: a returned ID outside the requested batch now fails closed instead of being dropped.
- No manifest, package or dependency changes; no new log event.
- **Still unverified live:** the root cause, and that large snapshots now open. **Phase 2 remains incomplete.**

## Phase 2 Pass 1 (snapshot hardening) implemented locally — 2026-11-12 (committed `17c0651`; included in 4.4.0)

**Implemented and verified locally (committed as `17c0651` and included in the subsequent `4.4.0` deployment; expiry flag live check remains unverified).** Pass 1 of the staged Phase 2 completion covers retention, uninstall, scale and partial snapshots. See [storage expiry check](docs/RELEASE_SNAPSHOTS.md#storage-expiry-check-pass-1).

- **Retention:** each listed snapshot now carries a storage-expiry flag (`confirmed`, `missing` or `mismatch`, with a one-day tolerance), shown as a list note when not confirmed. No extra requests; expired snapshots are still hidden by either date. Actual 90-day removal and lazy-deletion timing remain unverified.
- **Uninstall:** not tested by decision (it would need an uninstall and reinstall with consent); documented as unverified.
- **Scale and partial:** no code change needed; new end-to-end integration tests through the resolvers cover real-size data under 200 KiB, a 3-page partial comparison, and 200 combined IDs in two visibility searches.
- No new scopes, egress, permissions, packages or manifest changes; a minor version is expected.
- Local checks: see the Pass 1 report. Mutation checks on the expiry tolerance and the missing-expiry case each failed tests and were restored with matching SHA-256.
- **Live checks still to run, each separately approved:** the expiry flag on one saved snapshot, and scale and partial checks with a user-imported test release of more than 100 issues. A restricted issue remains out of scope. **Phase 2 remains incomplete.**

## Snapshot-to-snapshot comparison live checks — 2026-11-12

**Deployed to development as 4.2.0 and basic live checks passed on 2026-11-12.** Committed and pushed as `913abff`. `forge deploy` ran its own lint with "No issues found" (no MAJOR_VERSION_RULE); the installation stayed on major 4, Up-to-date, with no upgrade needed. See [snapshot-to-snapshot live checks](docs/RELEASE_SNAPSHOTS.md#snapshot-to-snapshot-live-checks--2026-11-12).

- Save, view, compare and delete each made one app call and worked.
- Comparing snapshot A (no label) with snapshot B (after a test label was added to PAY-2) showed exactly 1 changed field: PAY-2, Labels, "No labels" → "snapshot-pair-test". The earlier snapshot was "before", both save times and ages were shown, and the header said "Neither is current Jira data". The blocker check carried through ("Still blockers: PAY-1").
- Cleanup: PAY-2's labels were restored to their pre-test values and the test snapshots were deleted (the list was then empty); Jira's historical state was not restored.
- No `snapshot_storage_failed` or `snapshot_unreadable` event appeared in any log check.
- **Still unverified live:** a restricted issue, more than 100 combined issue IDs, and partial snapshots. **Phase 2 remains incomplete.**

## Snapshot-to-snapshot comparison implemented locally — 2026-11-12

**Implemented and verified locally** (later deployed and live-checked; see above). Built to the approved design: a **Compare with another snapshot** dropdown on an open snapshot compares it with another saved snapshot of the same release, earlier as "before". See [comparison between two snapshots](docs/RELEASE_SNAPSHOTS.md#comparison-between-two-snapshots).

- No new scopes, egress, permissions, packages or manifest changes; a minor version is expected.
- 3 to 5 Jira requests (visibility only, split at 100 IDs) and exactly 2 storage reads per compare, pinned by tests. No Jira issue collection; nothing is written.
- Hidden issues are excluded from both sides and counted once; a partial later snapshot suppresses "no longer in this release"; failures name the earlier or later snapshot.
- The comparison rendering moved to `SnapshotComparison.tsx`, shared by both comparison kinds.
- Local checks: **543 tests / 29 files** (32 new), typecheck, lint, format check, build and `git diff --check` pass. Mutation checks on the hidden-issue filter, the before/after ordering, the later-partial guard and the stale-result guard each failed tests and were restored with matching SHA-256.
- At the time, unverified live: a real change between two snapshots, a restricted issue and more than 100 combined issue IDs. The real change has since been checked live (above).

## Snapshot comparison live checks — 2026-11-12

**Deployed to development as 4.1.0 and basic live checks passed on 2026-11-12.** Committed and pushed as `c31cc75`. `forge deploy` ran its own lint with "No issues found" (no MAJOR_VERSION_RULE); the installation stayed on major 4, Up-to-date, with no upgrade needed. See [comparison live checks](docs/RELEASE_SNAPSHOTS.md#comparison-live-checks--2026-11-12).

| Step                      | Result                                                                   | App calls | Closed-code events |
| ------------------------- | ------------------------------------------------------------------------ | --------- | ------------------ |
| Version                   | **Compare with current** button present, so 4.1.0 is in use              | —         | —                  |
| List                      | Empty, as expected                                                       | 1         | —                  |
| Save                      | Saved 18:25:09, 2 issues                                                 | 1         | —                  |
| View                      | Banner, 2 issues, PAY-1 blocker "(as of the snapshot)"                   | 1         | —                  |
| Compare with no edit      | "No differences…", both timestamps, 2 unchanged, "Still blockers: PAY-1" | 1         | None               |
| Compare after PAY-2 label | "1 changed": PAY-2, Labels, No labels → snapshot-compare-test            | 1         | None (2 checks)    |
| Delete                    | In-page prompt, then "Snapshot deleted.", list empty                     | 1         | None               |

The test label was removed from PAY-2 afterwards. **Still unverified live:** comparison with more than 2 pages of current issues, a genuinely restricted issue, latency at scale, and Jira index lag under load. **Phase 2 remains incomplete.**

## Snapshot comparison implemented locally — 2026-11-12

**Implemented and verified locally** (later deployed and live-checked; see above). Built to the approved design: a **Compare with current** button on an open snapshot compares it with a fresh collection made as the invoking user, and the result is shown but never stored. See [release snapshots](docs/RELEASE_SNAPSHOTS.md#comparison-with-current-jira-data).

- No new scopes, egress, permissions, packages or manifest changes. The deploy confirmed a minor version (4.1.0).
- 4 to 6 Jira requests and 1 storage read per compare, pinned by tests.
- Partial current coverage suppresses "no longer in this release"; hidden issues are counted, never shown; a failed collection shows an explicit error and no partial comparison.
- Local checks: **511 tests / 27 files** (44 new), typecheck, lint, format check, build and `git diff --check` pass. Mutation checks on the coverage guard, the hidden-issue filter, change detection and the stale-response guard each failed tests and were restored with matching SHA-256.
- At the time, unverified live: change detection, latency, Jira index lag, a restricted issue and more than two pages. Change detection has since been checked live (above).

## Release snapshots implemented locally — 2026-11-12 (not deployed, uncommitted)

**Implemented and verified locally only; NOT deployed.** Development remains 3.1.0, so snapshots are not available on any site. This is the first Phase 2 slice, built under the approved decisions: a 90-day expiry, 10 snapshots per release (approximate), 100 issues per snapshot, Jira data only. See [release snapshots](docs/RELEASE_SNAPSHOTS.md).

- Users save snapshots explicitly. They are built on the server and stored in Forge KVS.
- Every read and write first re-checks project access and release scope as the viewer.
- A view returns only the saved issues that one ID-only Jira search confirms are still visible.
- Snapshots are shown in a separate historical panel with an age banner.
- Failure states are explicit, and logs carry closed codes only.
- No assignee or other personal data is stored.

**Manifest and dependencies:** adds the `storage:app` scope and the `@forge/kvs` 2.1.2 dependency. `@forge/api` moves from 8.4.0 to 8.5.0, which `@forge/kvs` requires; `package.json` now declares `^8.5.0`. No egress or product scope was added.

**`@forge/api` 8.5.0 note:** the release changes the `getAppContext()` runtime metadata contract. The Confluence connection check reads `getAppContext().installation.contexts`. The field is still declared in the 8.5.0 types, but the runtime effect is **unverified locally**. Confluence target classification should be observed once after any deploy.

**Deployment impact:** the next deployment is a major version, and it needs an installation upgrade with admin approval. Each of those steps needs separate approval.

**Forge lint, 2026-11-12:** a local `forge lint` run (CLI 15.0.0, no flags, no login, no deploy, no acknowledgement) exited with code 1. It reported one approval-level `MAJOR_VERSION_RULE` finding in `manifest.yml`: "Change due to scope modification".

- The finding is relative to the currently deployed default (development) environment. The run most likely used the existing stored Forge session to read that state.
- The CLI printed an update notice (15.0.0 to 15.1.0), which was not acted on.
- **Confirmed:** the major version for the `storage:app` scope change.
- **Still unverified:** the installation upgrade and consent flow, and how `storage:app` is handled on upgrade.

**Limitations shown in the panel:**

- Edited summaries are not re-checked.
- Any user with project access can delete any snapshot.
- No saver identity is recorded.
- Retention after uninstall is unverified.

**Boundaries:** target classification is unverified; **Phase 2 remains incomplete**; the 2026-11-07 `project.self` failure remains unexplained.

## Site-identity diagnostics implemented locally — 2026-11-12 (not deployed)

**Implemented and verified locally only; NOT deployed. Development remains 3.1.0, the logging is not live, and no Forge logs were read.** Commit `3e9a8d2` makes a future site-identity failure diagnosable without exposing any URL value:

- `trustedSiteOrigin` returns one of eleven closed rejection reasons instead of `undefined`. The rules and the accepted inputs are unchanged.
- `serverInfo` converts transport and unreadable-body failures into a coded error.
- The collector logs one closed code per failure: `site_lookup_failed` with the error code, or `site_identity_rejected` with the reason. Nothing is logged on success.

**User-visible effect:** **site-unavailable** and **site-lookup-failed** are unchanged, with the same states and wording. The one exception is that an unexpected code defect during the lookup now surfaces as the generic request-level `UPSTREAM_ERROR` instead of being reported as site-lookup-failed.

**Unchanged:** no UI change, no manifest, scope or dependency change, and request counts are the same: one `serverInfo` GET per Collect or Refresh.

**Verification:** `npm test` exit 0, 379/379 tests across 21 files, zero unhandled errors; typecheck, lint, `format:check` and `git diff --check` exit 0. Every rejection branch, the re-throw guard and the client conversion were mutation-checked. Details: [trusted-site investigation](docs/TRUSTED_SITE_METADATA_INVESTIGATION.md) and [selected-page behaviour](docs/CONFLUENCE_SELECTED_PAGE.md).

**Boundaries:** target classification is unverified; **Phase 2 remains incomplete**; the 2026-11-07 `project.self` failure remains unexplained (the value was absent or failed one of the checks; the exact value and failing check were not captured). Deploying this change would need separate approval.

## Trusted-site identity repair deployed — 2026-11-11

The serverInfo-based trusted-site identity repair (see [the investigation and implemented repair](docs/TRUSTED_SITE_METADATA_INVESTIGATION.md)) was implemented locally (`npm test` exit 0, 340/340 tests across 20 files, zero unhandled errors; typecheck, lint and format check exit 0), built (`npm run build` exit 0, 260 modules) and deployed as **development 3.1.0** (`forge deploy --environment development --approve MAJOR_VERSION_RULE`, exit 0, Forge lint no issues, one approval acknowledged, no upgrade-required warning). Manifest scopes remain exactly `read:jira-work` and `read:page:confluence` with no egress. Installation state was not re-queried after deployment. Receipt: `.cache/development-deployment-2026-11-11/`. **The current development build is 3.1.0; 3.0.0 references below are historical.** The approved single live collection retry on 3.1.0 was then executed once through the user's signed-in browser session, as recorded in the next section. The 2026-11-07 live attempt further below remains the recorded prerequisite failure on 3.0.0.

## First successful live selected-page collection — 2026-11-11

**First live-observed successful selected-page collection — 11/11/2026, 23:30:17 (UI local display), development 3.1.0.** One authorised retry, one click on **Collect selected page** for **PAY-1 → Confluence page 229702** (relationship **references**). The prior `site-unavailable` failure was **not reproduced** in this single retry; no `site-lookup-failed`, error or consent prompt appeared. The `serverInfo` prerequisite is not directly UI-observable; its success is inferred only from collection proceeding past the site prerequisite. Page evidence was returned: **229702 · Template - Decision documentation, version 1**, owner ID returned, version time 2026-11-03T23:36:00.302Z. Page text **partial** (reason `unsupported-node`). Labels: collected response, **0 visible entries**, 1 metadata page, API reported no further entries. Version history: collected response, **1 visible entry**, 1 metadata page, no further entries. UI-derived request count: **three Confluence GETs** (page, labels, versions). Jira controls in the same operation: blocker check 2 evaluated / 0 not evaluated; **PAY-1 remains an unresolved critical release blocker** (exact `release-blocker` label, explicitly null resolution); **PAY-2 remains listed with no finding (blocker non-match)**; PAY-2's no-reference control was not expanded and not observed. Observation file: `.cache/development-confluence-live-test/retry-2026-11-11-observation.json`. This is **one successful selected-page collection, not comprehensive Phase 2 verification**. It does not establish decision classification, issue-to-decision meaning, release readiness or complete page history; it does not establish broad Confluence access, support for all content nodes, pagination behaviour, repeated-run reliability or the failure branches; it does not establish that `serverInfo` succeeded beyond the observed fact that collection proceeded past the site prerequisite; and the three-request count is UI-derived, not actual network traffic. **Target classification is unverified** and **Phase 2 remains incomplete.**

## PAY-2 no-reference control observed — 2026-11-11

**PAY-2 no-reference control — one observed case, 11/11/2026, 23:37:06 (UI local display), development 3.1.0.** Read-only UI observation after a fresh page load and selection of **Atlas Payments v4.2 · Unreleased** (2 visible issues, 1 page, collected 23:37:06). Blocker check **2 evaluated / 0 not evaluated**; PAY-1 remained the sole critical unresolved release blocker; **PAY-2 listed with no finding (blocker non-match)**. PAY-2 context details: labels **No labels**, resolution **Unresolved**, Jira evidence link, collected 23:37:06. Description references: **0 supported references in inspected description content**, "No supported Confluence references in this collected description.", source PAY-2 · Jira description collected 23:37:06, with the disclaimer "Target content was not collected; target classification is unverified. Page access is not verified." **No Selected Confluence page evidence panel, no collect/refresh control, and no Confluence collection timestamp, page evidence, labels or version history was displayed for PAY-2**; no error, loading, partial or unavailable state appeared; no collect, refresh or retry control was clicked. This is **one observed Jira-only control case, not proof of all Jira-only paths**, and the absence of a visible reference does not prove the underlying description is empty. Observation file: `.cache/development-confluence-live-test/pay2-control-2026-11-11-observation.json`.

## Paired Collect + Refresh observed — 2026-11-11

**Paired Collect + Refresh — one observation, 2026-11-11, development 3.1.0, PAY-1 → Confluence page 229702.** Performed in one page session from the existing PAY-1 panel (release Atlas Payments v4.2 · Unreleased, issues collected 11/11/2026, 23:40:03, UI local display), with no reload between the two clicks and no second click on either control. **Collect (23:42:11):** page evidence returned, 229702 · Template - Decision documentation, version 1, owner ID returned, version time 2026-11-03T23:36:00.302Z, page response collected 23:42:11; page text **partial** (`unsupported-node`); labels collected response, 0 visible entries, 1 metadata page, no further entries (23:42:11); version history collected response, 1 visible entry (Version 1 · 2026-11-03T23:36:00.302Z), 1 metadata page, no further entries (23:42:12). **Refresh (23:42:43):** the button became disabled and the UI showed "Collecting selected page… Previous page evidence is not displayed." with the prior page, labels and version blocks hidden; the result then returned the same page, version, owner ID, version time, partial text reason, label count and version entry, with **every collection timestamp replaced** (reference revalidated 23:42:43, page response 23:42:43, labels 23:42:43, versions 23:42:43). Prior evidence was therefore **replaced, not retained**, with identical content. No error, consent prompt, stale-response or mismatch message appeared. The UI-derived count is three Confluence GETs per operation (page, labels, versions), six across the pair, within the authorised hard maximum of ten; it is not a network trace. The `serverInfo` prerequisite is not UI-observable and is inferred from each operation proceeding. **Target classification is unverified.** This is one paired observation: it does not establish comprehensive stale-response handling, failure branches, pagination, network freshness, complete page history, broad Confluence access or repeated-run reliability. Observation file: `.cache/development-confluence-live-test/pair-collect-refresh-2026-11-11-observation.json`.

## Selected-page refresh — first attempt not executed — 2026-11-11 (superseded by the paired observation above)

**Authorised single refresh — not executed, 2026-11-11.** After a fresh page load, release selection (collected 11/11/2026, 23:40:03, UI local display) and PAY-1 expansion confirming the same page-229702 reference, the selected-page panel showed **Not requested. Target content was not collected.** with a **Collect selected page** button; no **Refresh selected page** control was present. The refresh control exists only after a collection in the same page session, and the earlier collected state had been discarded by the page reloads used for the PAY-2 control. Executing a refresh would have required a new collection first (two Confluence operations), exceeding the single authorised refresh, so no control was clicked and no Confluence request was made. Blocker check remained 2 evaluated / 0 not evaluated with PAY-1 the sole critical blocker and PAY-2 without a finding. No refresh observation exists; stale-response and repeated-run behaviour remain unverified. Receipt: `.cache/development-confluence-live-test/refresh-2026-11-11-not-executed.json`.

## First controlled live attempt — prerequisite unavailable

The user reports one manual **development 3.0.0** controlled attempt for **PAY-1 → same-site Confluence target page 229702**, relationship **references**, attempted **07/11/2026, 23:37:54** (literal displayed time; timezone not supplied). The UI returned:

> unavailable: Trusted Jira site metadata is unavailable; Confluence was not requested.

- No successful collection time was reported.
- **Labels: Not requested. Version history: Not requested.**
- Target classification remains **unverified**.
- These are selected source/target identifiers, not identifiers returned by a successful Confluence page response.

**Live-observed prerequisite failure only.** This is not successful Confluence collection, a Confluence access denial, or evidence of an unconnected app. Displayed limits are configuration disclosures, not exercised pagination, extraction or collection limits. The implemented branch returns after Jira preflight and before the Confluence collector; no network trace was supplied, so that ordering/no-Confluence-request conclusion is source-derived, consistent with the UI, rather than an independently captured request count. No new PAY-1 blocker/PAY-2 control outcome was included in this report, so those checks are not newly verified on this attempt.

The assistant did not execute the browser attempt. Its preceding no-browser observation and read-only target preflight remain historical evidence; the user's report is the new functional observation. **The one controlled attempt has been used; no retry is authorized.** _(Historical as of 2026-11-07; a single further retry was later approved and succeeded on 2026-11-11, see the section above.)_ Phase 2 remains incomplete, successful Confluence collection remains live-unverified, and other runtime branches remain untested live.

See [the local trace, uncertainty, proposed fix and regression-test plan](docs/TRUSTED_SITE_METADATA_INVESTIGATION.md). No application/test/configuration code changed during this investigation; no live product or Forge API calls, retry, deployment, connection/permission change, target navigation or data edit occurred. Public API reference documentation was consulted, without calling the documented endpoint.

## Optional Confluence connection receipt — 2026-11-07

**The approved CLI optional-product flow succeeded, exit 0.** Forge reported **Install in Confluence complete** for **contextguard-dev.atlassian.net / development**. Read-only installation metadata now verifies **Jira (Required), Confluence** together under the **same installation ID**, major **3 (Latest)**, **Up-to-date**. This verifies connection/installation setup, **not page access or collection behavior**. **Phase 2 remains incomplete; all new Confluence collection behavior remains live-unverified.**

Preflight checks, all exit 0, confirmed no deployment newer than the original **2026-11-07T22:03:43.020Z** major-3 deployment, the existing Jira installation at major 3/latest, and version metadata unchanged at **2026-11-07T22:04:01.273Z**, **DEVELOPMENT**, with exactly **read:jira-work** and **read:page:confluence**, **no egress**. The approved manifest, package/lockfile and test-runner hashes remained unchanged. The exact deployed **3.0.0** comes from the prior successful deployment receipt plus unchanged deployment metadata; CLI installation/version JSON reports the major rather than independently exposing minor/patch.

Commands ran from the project directory after `source /Users/ohm/.nvm/nvm.sh`, `nvm use 24` (24.22.2), and `source .venv/bin/activate`:

| Command                                                                                                                                          | Exit | Verified result                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---- | ------------------------------------------------------------------------------------- |
| `./node_modules/.bin/forge deploy list --json`                                                                                                   | 0    | Latest deployment unchanged; no later deployment returned                             |
| `./node_modules/.bin/forge install list --json` — preflight                                                                                      | 0    | Existing Jira installation, development, major 3 (Latest), Up-to-date                 |
| `./node_modules/.bin/forge version details --environment development --major-version 3 --json` — TTY, Show all properties                        | 0    | Exact two scopes, no egress, unchanged version timestamp                              |
| `./node_modules/.bin/forge install --environment development --product confluence --site contextguard-dev.atlassian.net --major-version 3` — TTY | 0    | Install in Confluence complete; approved optional-product flow supported              |
| `./node_modules/.bin/forge install list --json` — readback                                                                                       | 0    | Same installation now lists Jira (Required), Confluence; major 3 (Latest), Up-to-date |

**Interactive permission result:** the CLI displayed exactly **read:page:confluence** and **read:jira-work**; the expected confirmation was accepted. No automatic confirmation flags were used. The development-app/production-site warning was acknowledged for the approved tenant while the Forge environment remained **development**. No additional scope, egress, separate user-authorization flow or unrelated settings change appeared. No alternative workflow was needed or attempted.

**Readback:** installation ID `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3`; site `contextguard-dev.atlassian.net`; environment `development`; product `Jira (Required), Confluence`; majorVersion `3 (Latest)`; appVersion `3`; status `Up-to-date`. Jira's connection remains intact in installation metadata; no new Jira functional/browser result is inferred. Successful permission/connection setup does not prove invoking-user access to page 229702, real page/body/labels/history parity, or runtime collection success.

No deployment, Jira upgrade, staging/production Forge change, browser verification, live Jira/Confluence product-content read, page 229702 fetch, user/group/page-permission change or data edit occurred. Historical live observations retain their original build/version bounds. Both unexplained test-failure episodes and later successful checks remain preserved without a resolved-root-cause claim. Tests were not rerun for this connection task.

**Next proposal — not authorized or executed:** the [single-operation selected-page live-test plan](docs/CONFLUENCE_LIVE_TEST.md) specifies opening the development app in PAY, selecting Atlas Payments v4.2, selecting PAY-1's existing page-229702 reference, then clicking **Collect selected page once**. This would perform live Jira reads/revalidation plus **at most five Confluence GETs**; it remains a separate approval. No automatic retry, additional user consent, target-link navigation, edits or release conclusions are included.

Local receipt: `.cache/development-confluence-connection-2026-11-07/connection-receipt.json`.

## Jira installation upgrade receipt — 2026-11-07

_Historical pre-connection receipt. The later optional-Confluence receipt above supersedes its connection status and next-action proposal._

**The existing Jira installation was successfully upgraded to development major 3.** Forge reported **Upgrade complete**, exit **0**. **Phase 2 remains incomplete; all new Confluence functionality remains live-unverified.** This installation result is not a product-content or browser verification.

Before the upgrade, read-only Forge deployment metadata returned a single successful major-3 deployment, created **2026-11-07T22:03:43.020Z**, environment key `default` (development), with no later deployment returned. This matches the previously reported **3.0.0** deployment. CLI deployment/version views expose major versions, not an independent full minor/patch value. Version details confirmed **DEVELOPMENT**, major **3**, deployment time **2026-11-07T22:04:01.273Z**, exactly **read:jira-work** and **read:page:confluence**, with **no egress entries**. The two timestamps are deployment-record creation and version metadata time, respectively.

Commands ran after `source /Users/ohm/.nvm/nvm.sh`, `nvm use 24` (24.22.2), and `source .venv/bin/activate`, from the project directory. Existing macOS Keychain login was used outside the sandbox; no credentials or authentication payloads were printed.

| Command / attempt                                                                                                                                   | Exit | Result                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------- |
| `./node_modules/.bin/forge deploy list --json`                                                                                                      | 0    | Read-only preflight; no later deployment returned                       |
| `./node_modules/.bin/forge version details --environment development --major-version 3 --json`, non-TTY                                             | 1    | Metadata prompt could not render; no mutation                           |
| Same version-details command in a TTY; select **Show all properties**                                                                               | 0    | Exact approved target scopes verified; no egress                        |
| `./node_modules/.bin/forge install --upgrade --environment development --product jira --site contextguard-dev.atlassian.net --major-version 3`, TTY | 0    | Existing Jira installation upgraded; no Confluence connection initiated |
| `./node_modules/.bin/forge install list --json`                                                                                                     | 0    | Installation metadata readback below                                    |

**Interactive scope outcome:** Forge displayed **additional scopes: read:page:confluence**, because upgrade prompts show additions rather than repeating the existing Jira scope. The complete target metadata was checked first and matched exactly the approved pair; the scope prompt was confirmed. No `--confirm-scopes` or `--non-interactive` was used. Forge also warned **development app to a production site**; that warning was acknowledged for the already approved exact tenant, while the Forge environment stayed **development**. This warning acknowledgment did not add permissions or connect another product. No separate product/user-consent flow appeared.

**Verified installation metadata:** ID `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3`, site **contextguard-dev.atlassian.net**, product **Jira**, environment **development**, `majorVersion: "3 (Latest)"`, `appVersion: "3"`, `status: "Up-to-date"`. The installed **major 3/latest status is independently verified**. Full **3.0.0** is the successful deployment receipt's version, consistent with the sole major-3 deployment and latest installation; the installation JSON does **not** independently expose minor/patch. The previous 2.3.0 installed baseline is historical, not current installation status.

Forge recommended a separate Confluence installation/connection command. It was **not run**. No new deployment, staging/production Forge change, Confluence connection, separate consent, live Jira/Confluence product-content read, page 229702 fetch, browser collection, data edit, dependency/configuration or scope change occurred. Both unexplained test-failure episodes and subsequent successful validations remain preserved; no resolved cause is claimed. The upgrade did not rerun tests or provide new functional verification.

**Next cloud action — separate proposal, not executed or approved:** connect optional **Confluence** on **contextguard-dev.atlassian.net** to the same ContextGuard **development** installation, targeting major **3**, currently deployed **3.0.0**. Confirm the target again if any deployment occurs before execution. The CLI's recommendation uses `forge install -p Confluence`; the bounded proposal adds the explicit approved-target major:

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source /Users/ohm/.nvm/nvm.sh
nvm use 24
source .venv/bin/activate
./node_modules/.bin/forge install --environment development --product confluence --site contextguard-dev.atlassian.net --major-version 3
```

This is an optional-product connection, distinct from the completed Jira upgrade. Keep confirmations interactive. Preserve Jira's `read:jira-work`; allow only Confluence's declared read scope **read:page:confluence**, with no new scope, egress, write permission, subscription or data change. Review any displayed connection/permission consent before proceeding; unexpected permissions or a different site/environment/build require fresh approval. Connecting the optional app makes the Confluence scope usable subject to invoking-user/page access and app access rules; it does not establish field parity or functional success. Separate user authorization, if subsequently requested by the app, remains a distinct approval. No app launch or live collection is included, even after connection. See [the Forge optional-product installation workflow](https://developer.atlassian.com/platform/forge/add-support-for-jira-as-an-optional-atlassian-app/#install-your-app-onto-jira) and [Atlassian's same-site connection administration guidance](https://support.atlassian.com/organization-administration/docs/installing-and-managing-app-access/#Marketplace-and-private-apps-compatible-with-multiple-Atlassian-apps).

Local receipt: `.cache/development-jira-upgrade-2026-11-07/upgrade-receipt.json`.

## Development deployment receipt — 2026-11-07

_Historical pre-upgrade receipt. The later Jira upgrade receipt above supersedes its installation status and next-action proposal._

**Successfully deployed ContextGuard 3.0.0 to the existing Forge development environment.** This is deployment verification only: **all new Confluence functionality remains live-unverified; Phase 2 remains incomplete.**

Commands were run from `/Users/ohm/Documents/projects/sbox/ContextGuard`, after `source /Users/ohm/.nvm/nvm.sh`, `nvm use 24` (Node 24.22.2) and `source .venv/bin/activate`:

| Command / attempt                                                                                     | Exit | Actual result                                                                                  |
| ----------------------------------------------------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------- |
| `npm run build`                                                                                       | 0    | TypeScript and Vite passed; 260 modules; same local JS/CSS artifact names recorded below       |
| `./node_modules/.bin/forge deploy --environment development --approve MAJOR_VERSION_RULE` — sandboxed | 1    | Keytar/macOS Keychain access error; no successful deployment receipt                           |
| Same exact deployment command — approved execution outside sandbox                                    | 0    | Forge lint: **No issues found**; deployed **3.0.0 / development**, **1 approval acknowledged** |

The user explicitly approved MAJOR_VERSION_RULE for this deployment. No other rule was acknowledged, no `--no-verify` was used, and no manifest, dependencies, runtime, modules or runner configuration changed. Forge warned: **new scopes or egress URLs detected; run forge install --upgrade to put them into effect**. That is the CLI's generic wording: the approved manifest adds only `read:page:confluence` alongside `read:jira-work`; no new egress configuration was added. The Runs on Atlassian eligibility message is informational, not a security or live-functional verification.

**Installation status:** no install/upgrade command, installation metadata query, Confluence connection, consent, permission change, live Jira/Confluence read, page 229702 fetch, browser collection or data edit occurred. The last user-verified installed baseline is **2.3.0**; it is **expected to remain on that prior major-2 baseline**, but the currently installed version was **not independently verified in this session**. A successful major-3 deployment is not an installation upgrade.

**Next cloud action — proposal only, not executed:** upgrade the existing **Jira** installation on **contextguard-dev.atlassian.net**, **development**, to **major 3 (currently deployed version 3.0.0)**. The CLI pins a major, not a minor/patch; confirm the intended target again if another deployment occurs before execution. Leave scope confirmation interactive; stop if anything beyond the approved Jira/Confluence read scopes or a Confluence connection is requested.

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source /Users/ohm/.nvm/nvm.sh
nvm use 24
source .venv/bin/activate
./node_modules/.bin/forge install --upgrade --environment development --product jira --site contextguard-dev.atlassian.net --major-version 3
```

This upgrade and any displayed permission consent need separate approval. Preserve `read:jira-work`; review the newly declared `read:page:confluence`. No automatic scope confirmation, optional-product connection or collection is included. The required Jira installation must be upgraded before a separately authorized same-site Confluence connection. A controlled live test additionally requires an authorized installer/admin, separately approved Confluence connection/consent where required, an invoking user with access to the existing target page, and explicit approval for read-only collection. Target page 229702 is known from earlier user observations but was not fetched or checked now. See [CLI install options](https://developer.atlassian.com/platform/forge/cli-reference/install/) and [required/optional app compatibility](https://developer.atlassian.com/platform/forge/app-compatibility/).

Both unexplained test-failure episodes and subsequent successful runs below remain preserved; no resolved root cause is claimed. Latest full default check: **325/325 tests / 20 files, zero unhandled errors, exit 0**. This deployment reran the approved build and Forge deployment checks, not the test suite. Local receipt: `.cache/development-deployment-2026-11-07/deployment-receipt.json`.

## Local selected Confluence page slice — 2026-11-07 (pre-deployment history)

**Pre-deployment checkpoint:** implemented locally under the subsequent bounded approval, then undeployed/live-unverified. The newer deployment receipt above supersedes deployment/approval status only. Phase 2 remains incomplete. See [behavior, files, bounds, limitations and the conditional cloud proposal](docs/CONFLUENCE_SELECTED_PAGE.md). Installed development **2.3.0** is unchanged. No scope/dependency/manifest/runtime/module change, cloud action, live API read or data edit occurred; page **229702 was not fetched**.

The on-demand `getConfluencePage` resolver revalidates the invoking user's Jira project/release/issue and collected description reference before a selected same-site page read. The trusted origin comes from the authenticated Jira project response, not the payload; existing search fields are preserved with **project** added for validation. Only the approved page, versions and labels routes use `api.asUser()`. Runtime installation metadata can distinguish a known absent same-site connection; missing metadata and ambiguous HTTP errors do not diagnose a connection/permission cause.

Page, labels and versions retain source/page ID/time and independent not-requested, unavailable, denied, failed, available and partial evidence distinctions. Missing/malformed metadata is not an empty list. Reads are bounded to **one page plus two metadata pages per route** (maximum **five Confluence GETs**, **100 labels / 40 versions**), with safe cursor validation and deduplication. Parse bounds are **1,000,000 response characters / 200,000 ADF JSON characters**; extracted plain text is **20,000 characters / 1,000 elements / depth 24**. No arbitrary URL, embedded media, profile, approval or classification endpoint is fetched. The UI remains within description details; it shows literal reference provenance and unverified classification, not readiness or a score. The grouped map does not aggregate this on-demand evidence.

New request generations hide prior evidence at refresh start and ignore superseded responses, including release/issue/page/provenance changes, A → B → A, unmount, Jira refresh and pagination replacement. Failed refreshes do not reuse old page evidence/times. The original Jira/blocker guards remain intact.

Observed local verification, with Node **24.22.2**, `.venv` active and unchanged default workers/timeouts:

- Focused collector/transport/resolver/hook suite: **65 pass / 4 files**; subsequent expanded focused suite: **87 pass / 7 files**. Final request-state refinement: **19 pass / 2 files**. All Confluence transport is mocked.
- First full run: **310 pass / 1 failed suite**, because the existing description-reference test lacked a bridge mock after the nested collector import. Its test boundary now mocks the new dependency; no assertion was removed or weakened.
- A focused test demonstrated duplicate `rel="next"` ambiguity in the new parser. It now stops with partial/unknown coverage without following either pointer; the expanded focused suite passed afterward.
- Complete default **`npm run check` passed at the 321-test / 20-file checkpoint**, including ESLint, format, TypeScript and Vite build (260 modules).
- After four additional request-state cases, a subsequent default check **failed: 288 passed / 37 failed, 3 failed / 17 passed files, 15 unhandled errors**. The complete log is preserved in `.cache/confluence-local-verification-2026-11-07/`, with all failing headers/error inventory in `failed-run-inventory.json`. Four cases timed out at 5,000 ms (one existing App reference-refresh case, both new App integration cases, and the new reference-selection/pagination UI case); the unhandled errors were `releases.find` render exceptions. The remaining failures were assertions/queries; their underlying cause is not established. This does **not** explain or fix the earlier 39-failure/16-error incident.
- A bounded recheck of the three affected files passed **43/43**, exit 0, with no unhandled errors. No timeout, worker cap or speculative application/test change was applied in response to the intermittent full-run failure. Deployment readiness must retain this limitation rather than silently treating the suite as consistently green.
- The resumed final `npm run check` also completed with **exit 0: 325/325 tests in 20 files, zero unhandled errors**, ESLint, formatting, TypeScript and build passed. This additional passing run does not explain or erase the retained intermittent failure.
- **Latest complete default recheck: `npm run check`, exit 0 — 325/325 tests across 20 files, zero unhandled errors**, ESLint, formatting, TypeScript and Vite build all passed. A separate **`npm run build` passed, exit 0**, with **260 modules**. This is **83 additional tests** over the 242-test baseline; it does not erase the earlier timeout run or establish consistently green default execution.
- Full local `@forge/manifest.validate(false, 'manifest.yml')`: **pass**, `success: true`, `errors: []`. SHA-256 assertions confirm the approved manifest, package file, lockfile and Vitest configuration are unchanged. Forge lint was not rerun or approved; no cloud/API validation was performed.

Local logs and the failed-run inventory are preserved separately from the concluded investigation in `.cache/confluence-local-verification-2026-11-07/`. The final formatting/diff result is recorded with the [validation summary](.cache/confluence-local-verification-2026-11-07/verification-summary.json). The new main/bridge/CSS build artifacts are **local only** (`index-74D1O1sE.js`, `index-CF_Dh6rw.js`, `index-ALyBH2jN.css`), not served-browser observations. The exact development-only cloud command is a **conditional proposal**, not an executed or unqualified deployment recommendation while default-suite consistency remains unresolved.

The earlier test investigation is accepted as concluded for now: its original failure remains unexplained, its evidence/limitations are preserved, and no speculative repair was made. The latest Confluence validation recurrence is recorded separately. **Forge's MAJOR_VERSION_RULE remains unapproved; Forge lint is not fully passed.** All existing local/live reliability gaps remain open, including longer cursor cycles/changing-page/permission scenarios; all new page/metadata parity, access, pagination, refresh and navigation remain unverified live.

## Local default-test investigation — 2026-11-07

Historical receipt: the user accepted this investigation as concluded for now before authorizing the selected-page implementation. Its original cause remains unexplained; the separate new validation recurrence above does not revise that historical diagnosis.

**The original failure was not reproduced; no demonstrated code/test/configuration defect was fixed.** See the [investigation report](docs/TEST_RELIABILITY_INVESTIGATION.md) for preserved evidence, original-output limitations, actual configuration, commands, counts and resource measurements.

The captured default reproduction passed **242/242**, the App file passed **35/35**, the frontend group passed **65/65**, and two individual refresh cases each passed. Two subsequent exact **`npm test`** runs and the exact **`npm test -- --maxWorkers=2`** comparison each passed **242/242 across 14 files**. Exact **`npm run check`** passed with default workers, including ESLint, formatting, all 242 tests, TypeScript and frontend build; separate **`npm run build`** also passed. Final repository formatting and diff checks passed. Every executed reproduction reported **zero unhandled errors**. A zero-match initial diagnostic filter is documented and excluded from verification.

Default settings remain **7 fork workers**, file isolation/parallelism enabled, **5,000 ms** test timeout and **10,000 ms** hook/teardown timeouts. No tests were skipped in complete runs, assertions weakened, errors suppressed, timeout increased or concurrency capped. Early high-load runs and later lower-load repetitions all passed. Resource contention and mock-queue carryover remain hypotheses; the incomplete original output prevents a complete inventory of its 39 failures / 16 errors or a definitive root cause. A passing rerun does not retrospectively fix the original failed command.

The approved manifest and package/lockfile/runner-config hashes are unchanged. Only verification documentation and local ignored diagnostic/build artifacts changed in this investigation. **Phase 2 remains incomplete; undeployed functionality remains live-unverified. Installed development 2.3.0 is unchanged.** The Forge **`MAJOR_VERSION_RULE` approval remains unapproved**; Forge lint is not marked fully passed. No Confluence implementation, live read (including page 229702), deployment, installation/upgrade, consent, connection, permission change or data edit occurred.

## Approved local manifest validation — 2026-11-07

Only the user's two approved manifest additions were applied: **read:page:confluence** alongside **read:jira-work**, and `app.compatibility` with Jira required / Confluence optional. A unique-key YAML parse and structural comparison against the original manifest passed: the existing single app, ID, runtime, modules, resources and unrelated permissions/settings are preserved. No application source, tests or dependencies were changed during this validation step.

**Installed baseline remains development 2.3.0 with read:jira-work.** The local declaration grants no installed Confluence access. No deployment, installation/upgrade, connection, consent, permission change, live Confluence read or data edit occurred; page **229702 was not fetched**. Phase 2 remains **incomplete**, and undeployed functionality remains **live-unverified**.

Actual validation used Node **24.22.2** with `.venv` activated:

- Full installed `@forge/manifest` validation, `validate(false, 'manifest.yml')`: **pass**, `success: true`, `errors: []`.
- YAML preservation assertion: **pass**; exactly the approved additions, with no duplicate keys.
- `npm run check`: **failed** at regression tests after ESLint and formatting passed. **203 passed / 39 failed, 5 failed / 9 passed test files, 16 unhandled errors**. Observed failures include `releases.find` receiving undefined at `src/frontend/App.tsx:27`. Root cause is not established; this manifest-only approval does not authorize code/test repairs. The earlier 242-test pass below is historical and does not override this failed run.
- Diagnostic rerun, `npm test -- --maxWorkers=2 --reporter=json --outputFile=/private/tmp/contextguard-manifest-validation-tests.json`: **pass, 242/242 tests across 14 files**, no failed or pending tests. The initial run used default parallelism while the machine was under heavy load (observed load averages above 150). Reduced concurrency passed without source/test changes, but the cause of the original failures and default-run reliability remain unresolved. This does not turn the failed aggregate command into a pass.
- `npm run build`, run separately because the failed aggregate check did not reach it: **pass**, including `tsc --noEmit` and Vite, **257 modules**. Build artifacts are local only.
- `npm run forge:lint -- --environment development`: **exit 1**, **0 errors, 0 warnings, 1 approval** (`MAJOR_VERSION_RULE`): the scope modification would trigger a major-version upgrade in the default environment on deployment. No `--approve`, `--fix`, deployment, upgrade or consent action was taken. This is not a Forge-lint pass or an authorization for any cloud action.
- `git diff --check`: **pass** at the manifest validation checkpoint.

The [access proposal](docs/PHASE2_ACCESS_PROPOSAL.md) lists the three exact planned Confluence v2 reads and their documented scope. No extra label/history/metadata scope is needed for those listed routes; actual connection, user/page access and returned field availability are unverified. Missing or inaccessible evidence must remain unavailable/partial/denied/error rather than becoming a known empty value. The collector, its normalization and mocked transport tests remain unimplemented.

**Historical handoff at this checkpoint:** investigate the default-parallel failures without changing access/cloud state, then consider a separately approved local Confluence collector. The subsequent investigation receipt above supersedes this handoff: repeated default checks now pass without a fix, while the original cause remains unresolved. No Confluence implementation was authorized by the investigation approval. All existing live gaps and later Bitbucket/Graph/storage prerequisites remain open.

## Phase 2 local implementation progress — 2026-11-07

The user authorized starting the pending Phase 2 work sequentially. **The following implementation items are complete and locally tested; Phase 2 as a whole is not complete.** Nothing has been deployed: the installed development version remains **2.3.0**, with only **read:jira-work**.

| Item                       | Actual result                                                                                                                                                                                                                                     | Verification boundary                                                                                                                                                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Expanded Jira evidence     | Implemented: reporter/assignee identity evidence, observed participants, explicit link type/direction, parent/subtasks, per-issue fix versions, description text, explicit description criteria section, returned comment preview and update time | Local fixtures only. Link targets are not fetched or classified as blockers/dependencies; participants and comments are bounded observations                                                                                                                                        |
| Shared Phase 2 contracts   | Implemented `ReleaseContext`, Jira issue alias, page/decision/claim, PR, dependency, person/team, evidence, general finding and per-source result types                                                                                           | TypeScript plus assembler/UI fixtures. A contract does not implement its source collector, claim extraction, classification or risk rule                                                                                                                                            |
| Normalized assembly        | Pure assembler implemented: issue/person deduplication, source evidence, collection window and available/partial/unavailable/denied/error distinctions                                                                                            | Optional-source inputs are normalized test fixtures only; runtime currently supplies Jira data and explicit unavailable states for other sources. No new source request or backend orchestration is implied                                                                         |
| Grouped context map        | Implemented compact expandable grouped view; Jira evidence and links, people, source collection time, unavailable other sources, known-empty versus denied/error states                                                                           | Locally tested. New view deployed as development 3.0.0 (current development build 3.1.0), installed at major 3 (Latest), but live-unverified; successful empty fixture sources are not runtime fallback data                                                                        |
| Selected Confluence page   | Implemented locally: on-demand page/text/labels/version-history collection with provenance, availability/coverage, backend reference validation and guarded UI                                                                                    | Mocked local tests; deployed as development 3.0.0, trusted-site repair deployed as 3.1.0 on 2026-11-11; one successful live collection observed 2026-11-11 (PAY-1 → page 229702), not comprehensive verification; default-suite instability is retained in the latest receipt above |
| Bitbucket / Teamwork Graph | **Not implemented**; access/design prerequisites tracked in the proposal below                                                                                                                                                                    | No connection, authentication, installation or source API call performed                                                                                                                                                                                                            |
| Persistent snapshots       | **Not implemented**; storage access/design remains pending                                                                                                                                                                                        | No package, scope or storage write added                                                                                                                                                                                                                                            |

Jira search preserves existing fields and adds **reporter, issuelinks, parent, subtasks, fixVersions, comment**. Existing project/release/user checks, selectors, error behavior, description-reference semantics and label blocker rule remain intact. Rich fields preserve known empty, missing/malformed and partial observations. Plain text is React-escaped, not rendered as HTML; person evidence excludes email/profile blobs. Links retain returned type/direction with source issue/time, without a risk or readiness inference.

**Boundaries:** description text is limited to **20,000 characters, 1,000 elements and depth 24**; at most **100 items per returned list** are normalized. Comment text additionally shares a **20,000-character budget per issue**, so many long comments cannot each consume a full separate text budget. The comment preview exposes returned page offset/visible total/continuation or unknown coverage; it does not enumerate every comment page. Participants cover returned assignee/reporter/comment authors, not all participants. The first explicit **Acceptance criteria** ADF heading supplies an inspected section only; arbitrary prose, custom fields and other sources are not assumed. No heading means **not found in collected description**, not a global missing-criteria finding. Missing/partial description makes criteria evidence unavailable. An invalid comment body stays unavailable, and partial empty extraction is not shown as explicitly empty. Invalid calendar dates remain unavailable.

Earlier local checks on Node **24.22.2**, with `.venv` activated (historical results; the latest manifest-validation receipt above records the subsequent default-parallel failure, reduced-concurrency pass and Forge approval item):

- **`npm run check`: pass** — ESLint, repository formatting, **242 tests across 14 files**, TypeScript and frontend build. Jira/bridge calls are mocked; 26 tests added since the 216-test baseline.
- **Forge lint: pass** — development environment, no issues found. The sandbox first blocked Keychain access; the approved read-only rerun used the existing login. No login, permission or installation change was performed.
- Tests cover returned direction/provenance, deduplication, known-empty versus missing/malformed/partial fields, text/inspection limits, explicit criteria semantics, safe text rendering, unavailable/denied optional sources, source collection times, navigation callbacks, refresh replacement and existing blocker regressions. This is not comprehensive reliability or live validation.

The local build generated `index-BVA_bx3Y.js`, `index-CuKAeUeS.js` and `index-BXFYlVq_.css`. These are **local artifacts**, not newly served-browser observations. No development deployment/version is claimed.

**Current access boundary:** the [Phase 2 access proposal](docs/PHASE2_ACCESS_PROPOSAL.md) records the approved local **read:page:confluence**, Jira-required/Confluence-optional declarations and subsequent selected-page implementation. Development 3.0.0 deployment and MAJOR_VERSION_RULE were subsequently approved and completed, and the trusted-site repair was deployed as development 3.1.0 on 2026-11-11; the separately approved Jira installation upgrade is verified at major 3 (Latest), Up-to-date. The separately approved optional Confluence connection has now succeeded and is metadata-verified alongside Jira; separate user authorization (if requested) and live collection remain unapproved. See the latest deployment and validation receipts above, including unresolved intermittent test failures. Bitbucket authentication, Graph query/scopes and `storage:app`/KVS remain separate later proposals. All new functionality remains **live-unverified**, and all prior Phase 1/live reliability gaps remain open.

## Phase status reconciliation — 2026-11-07

| Phase                  | Implementation                                                                                                                    | Local verification                                                                                                                                                                                                                                          | Live acceptance                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 — Forge foundation   | **Complete** for the original foundation feature checklist                                                                        | Existing collector, resolver, transport and UI fixture coverage; previously recorded tooling/build checks passed                                                                                                                                            | **Partially complete**: PAY fix-version selection/retrieval, rendering, release-list reset/reselection, issue refresh success and both table issue-key links verified by user. Epic retrieval, permission/error branches, multi-page retrieval, an empty selected release and full frontend credential-boundary acceptance remain open                                                                                                                                                                                                  |
| 2 — Context collection | **Partial**: bounded Jira evidence, contracts/assembly/map, and on-demand selected Confluence page collection implemented locally | Latest default **325/325 / 20 files** and full check/build pass; earlier 325-test run had timeouts/errors, so consistency remains unresolved; deployment Forge lint reported **No issues found**, **1 explicitly approved MAJOR_VERSION_RULE acknowledged** | Existing 2.3.0 Jira/reference functional observations only. Development 3.1.0 deployed (3.0.0 on 2026-11-07, trusted-site repair 3.1.0 on 2026-11-11); major 3 (Latest), Up-to-date and Jira (Required), Confluence setup metadata-verified on the same installation; one successful live selected-page collection observed 2026-11-11 (PAY-1 → page 229702, single operation; failure branches, pagination and repeated runs unverified); broader source orchestration, other collectors, map integration and snapshots remain pending |
| 3 — Risk engine        | **Partial**: one pure exact-label/null-resolution blocker rule, typed report and compact findings UI                              | Existing match/nonmatch/not-evaluated, evidence, deduplication and replacement/refresh tests                                                                                                                                                                | Initial single-page PAY-1 positive/PAY-2 control happy path complete, including historical 2.2.0 blocker navigation/refresh. No full rule engine, linked-blocker detection or score is implemented or live-verified                                                                                                                                                                                                                                                                                                                     |

No missing core Phase 1 feature was identified by the earlier source/test-inventory review. Known reliability-hardening gaps remain tracked: longer cursor cycles, changing page membership/permissions, exhaustive race scheduling, timeout/cancellation, evidence expiry/invalidation and index reconciliation. These are not declared implemented or comprehensively verified. The earlier documentation-only review used the **216-test/10-file** baseline; the subsequent authorized Phase 2 implementation and **242-test/14-file** run are recorded above. No dependency audit was rerun.

The bounded frontend review found no credential value in the supplied excerpts; the keyword searches and static call trace do **not** establish a security pass. Symbol tracing stops at the inspected module re-export wrapper; the proposed `invoke =` search has no reported result and is not required to continue this documentation/planning task. Document/CSS content, the unobserved chunk, exact module/build identity, parent-frame/bridge behavior and broader credential-boundary acceptance remain inconclusive. Historical verification receipts below retain their original scope.

Phase 2/3 backlog details below follow the implementation prompt's phase definitions. The product plan's section 8.1 lists **decision drift** among five MVP rules and treats stale requirements as additional; the implementation prompt instead assigns **stale requirements** to Phase 3 and the decision-drift engine to Phase 4. Preserve the explicit prompt's phase order; no drift, semantic classification or approval inference is added to the current rule.

The earlier reconciliation was documentation only. The user subsequently authorized Phase 2 implementation, followed by the specific local manifest approval recorded above. The local manifest now declares **read:jira-work** and **read:page:confluence**; the installed development 2.3.0 baseline retains only **read:jira-work**. No dependency, data, deployment, installation or cloud permission change was made during the manifest validation step.

## Local description-reference increment — 2026-11-04

**Implemented, locally checked, and deployed after explicit approval as development 2.3.0. The user verified the single-page no-reference baseline, then supplied post-edit screenshots showing one PAY-1 reference to page 229702 and PAY-2 as the zero-reference control on 2026-11-05.** Positive extraction/rendering is live-verified only for this single-reference happy path, including source/basis/time and target-content/classification disclaimer rendering. Navigation, multiple-reference selection, other evidence branches and all-field preservation remain unverified. Historical 2.2.0 confirmations are preserved; this is not comprehensive validation.

Reliability work was performed first. New App tests prove that previously displayed findings are removed and replaced by not-evaluated when later duplicate-page labels or refreshed resolution become unavailable. Non-permission refresh failures (upstream, rate limit, bridge rejection) hide old evidence and timestamps, surface errors, and recover through a fresh collection. New hook tests cover same-release overlapping refresh successes/failures, a superseded initial response, and late pagination responses after a newer refresh succeeds or fails. The initial reliability cases passed against the existing request lifecycle; no request-generation defect was exposed. Those guards remain unchanged. Failed-page UI copy now explicitly identifies retained evidence as previously collected/partial; failed full collection also explains that no evidence is displayed. Failed requests do not advance collection time.

The existing invoking-user Jira enhanced search now additionally collects **description**, preserving all current fields and project/release/access checks. A bounded structural ADF extractor supports text link marks and URL inline cards. It retains literal **references / hyperlink-in-collected-description** semantics, source issue/evidence/time, and deduplicated target candidates with per-occurrence original hyperlink, source path, and optional source-authored text. Only validated same-site Confluence page forms are navigable; site context is a UI presentation/navigation check, never backend authorization. No linked content is fetched or classified.

Existing issue details now show reference count/selection, source/target, relationship basis, occurrence count, collection time, uncollected target content/unverified classification and access, extraction limits, and partial/excluded-link states. Missing/malformed descriptions remain distinct from successful zero-reference collection. **Unsupported links alone do not make collection fail or traversal partial.** Limits are **1,000 document elements** (including marks), nesting depth **24**, and **200 hyperlink occurrences**. Partial extraction retains known evidence and limits counts to inspected content. Collection time explicitly does not guarantee Jira index freshness.

Changed files for this increment:

- Backend: `src/backend/collectors/jira.client.ts`, `jira.normalization.ts`, `jira.types.ts`.
- Shared: `src/shared/types/release.ts`, new `src/shared/types/description.ts`, new `src/shared/context/descriptionReferences.ts`.
- UI: `src/frontend/App.tsx`, `components/IssueContextDetails.tsx`, new `components/DescriptionReferences.tsx`, `styles/global.css`.
- Tests/fixtures: `tests/frontend/App.test.tsx`, new `DescriptionReferences.test.tsx` and `useReleaseContext.test.tsx`; `tests/resolvers/context.test.ts`, `jira.client.test.ts`, `jira.normalization.test.ts`, new `descriptionReferences.test.ts`; `tests/fixtures/releaseContext.ts` and new `descriptions.ts`.
- Documentation: this status, `README.md`, `DECISIONS.md`, and [updated coverage/scope report](docs/CONTEXT_COVERAGE_AND_NEXT_INCREMENT.md). The pre-existing landing support draft remains unsubmitted; neither original specification was modified.

Actual checks with Node **24.22.2**, npm **11.19.1**, local Forge CLI **15.0.0**, and `.venv` activated:

| Check                                             | Result                                                                                                                                                     |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run test`                                    | **Pass: 216 tests across 10 files**, 79 more than the 137-test baseline; Jira/bridge calls mocked                                                          |
| `npm run lint`                                    | Pass; zero warnings                                                                                                                                        |
| `npm run typecheck`                               | Pass separately and within build                                                                                                                           |
| `npm run build`                                   | Pass; TypeScript and Vite, 254 modules transformed                                                                                                         |
| `npm run forge:lint -- --environment development` | Pass: **No issues found**, exit 0. Initial sandbox Keychain failure; approved read-only rerun used the existing login. No authentication/permission change |
| `npm run format:check` / `git diff --check`       | Pass; all matched files use Prettier style and the tracked diff has no whitespace errors                                                                   |

**Remaining local gaps:** longer cursor cycles, changing page membership/permissions, exhaustive race scheduling, timeout/cancellation, age/expiry/invalidation policy, and search-index reconciliation. Multi-page data is not atomic; last retrieved duplicates replace prior observations without Jira content-version comparison. The ADF extractor is bounded and structural, not a complete schema validator. These tests do not complete all reliability verification.

**Remaining live gaps:** full raw API/transport/ADF parity, missing required evidence, multi-page retrieval, refresh failure/stale-evidence handling, multi-reference selection, duplicate-reference/provenance merging, reference/source/target navigation, malformed/partial/unsupported-link branches, traversal-limit behavior and missing site context. The limited 2.3.0 no-reference and single-reference rendering, collection-time/coverage display, reported refresh result, PAY-1 finding and PAY-2 nonmatch are verified only to the extent of the reports/screenshots below. The user reports PAY-1's label and fix version retained; all-other-field/history preservation is not verified. PAY-1 blocker navigation remains historically verified on 2.2.0, not newly reported on 2.3.0. Rendering the target URL/disclaimer does not verify target access/content/classification. No broader rules, score, drift, Confluence collector, Bitbucket, Teamwork Graph, Rovo, or MCP is live-verified.

No dependencies, scopes, manifest, installation, Jira data, demo content, storage, LLMs, Confluence fetching, subscriptions, or permissions changed. Local implementation was followed by only the explicitly approved existing-development deployment recorded below.

Exact **development-only deployment approved and executed on 2026-11-04**:

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source /Users/ohm/.nvm/nvm.sh
nvm use 24
source .venv/bin/activate
npm run forge:deploy
```

The existing script built and ran `forge deploy --environment development` for the existing app `ec18e41f-f0a3-47ca-82c7-2c149df539f0`, used by the existing installation on `contextguard-dev.atlassian.net`. No staging/production, install/upgrade, scope change, or data write command was run.

### Description-reference deployment receipt — development 2.3.0

- Actual CLI result: **Deployed contextguard to the development environment**; resulting Forge app version **2.3.0**, command exit code **0**. The version is taken from the receipt, not inferred from package metadata or predicted.
- Node **24.22.2**, npm **11.19.1**, project-local Forge CLI **15.0.0**; `.venv` activated. The approved command ran with network and existing Keychain access.
- TypeScript and Vite build passed, **254 modules transformed**. Forge deployment lint reported **No issues found**. Packaging, upload, manifest validation, and environment deployment completed.
- No unexpected permission, installation, or configuration change was requested. Only `read:jira-work` remains declared. No dependency, app install/upgrade, Jira content, Confluence content-fetching/classification, staging, or production change occurred.
- The **216 local tests across 10 files** recorded above are fixture verification from implementation; this deployment reran build/TypeScript and Forge lint, not the test suite or live integration checks. No assistant live Jira/browser/API verification was performed. Browser surface inventory returned no connected apps or browsers.
- **At deployment time all new functionality was live-unverified.** Subsequent 2026-11-05 reports/screenshots verify the single-page no-reference baseline, one positive PAY-1 reference/rendering case and reported refresh/blocker results below. Selection/navigation, other evidence states and expanded failure/race behavior remain live-unverified. Raw API parity, missing evidence, multi-page retrieval, refresh failure/stale handling, longer cursor-cycle and changing-page gaps remain open.
- Status/README/coverage-report deployment summaries updated; documentation formatting and `git diff --check` passed. The manifest and package files have no changes from Git HEAD. The landing support draft remains unsubmitted. Stopped before any test-data changes.

### Original read-only browser checklist for development 2.3.0 — limited results reported below

1. Open ContextGuard using the working PAY project navigation/direct URL and confirm the Dev badge. Select **Atlas Payments v4.2**. Check PAY-1/PAY-2 summaries, status/owner and issue counts. With unchanged evidence, expect exactly one critical unresolved blocker for **PAY-1** and **PAY-2** as an evaluated nonmatch; no readiness verdict or score.
2. Click **View blocker evidence for PAY-1** and confirm the correct Jira issue; separately check PAY-2's Jira evidence navigation. Record exactly which controls were tested. Prior 2.2.0 navigation does not establish a 2.3.0 result.
3. Return to ContextGuard and click **Refresh issues**. Confirm loading/replacement, a successful collection time and the expected finding/control. Record any error rather than calling it a successful refresh. Collection time is retrieval time, not proof of Jira index freshness.
4. Expand each issue's existing context details and inspect **Description references**. Record the actual state: successful zero-supported-reference collection, missing description, malformed evidence, partial extraction, unsupported-link exclusions, or unavailable site context. Do not manufacture missing/partial cases or change permissions/data; only observed states become live-verified. Unsupported links alone must not imply collection failure.
5. If an existing supported reference is present, check source issue, target URL/page ID, **references**, **This hyperlink appears in the collected issue description**, and collection time. If several exist, confirm total count and selection of each. Inspect extraction limits/partial coverage and retain visible-issue pagination scope. Check the explicit **Target content was not collected; target classification is unverified. Page access is not verified** disclaimer. Rendering does not verify target existence, classification, content, access, or navigation.

### Suitable existing reference and conditional manual test-data proposal

**Read-only inspection result — user's subsequent report:** PAY-1: **none**; PAY-2: **none**. Neither description contains a matching Confluence hyperlink or URL inline card. The user confirmed that no descriptions were edited and no links were added. This establishes the reported existing-data baseline only; it does not verify ContextGuard's description collection, extraction, or no-reference rendering. No raw field parity, explicit null/empty/missing distinction, or target page is inferred from this report.

**No-reference app baseline: manually verified on 2026-11-05, based on the user's report.** Development **2.3.0** deployment was already complete; no repeat deployment was run. After selecting Atlas Payments v4.2 and clicking Refresh issues, the user reports **2 visible issues loaded; 1 page retrieved; Jira reports no more visible results; no errors**. First/latest page collection time is **05/11/2026, 10:07:03**, preserved as displayed without inferring timezone, raw API time, or index freshness.

Both **PAY-1 and PAY-2** display **0 supported references in inspected description content**, **No supported Confluence references in this collected description**, and Description collected **05/11/2026, 10:07:03**. This verifies successful no-reference rendering and the reported collection-time display on the two retrieved visible issues. It does not validate positive extraction, missing/malformed/partial evidence, other pages, or all work in the release.

Blocker result: **2 evaluated; 0 not evaluated; 2 retrieved visible issues**, exactly **one critical unresolved PAY-1 finding**, and **PAY-2 evaluated/nonmatching with no finding**. The user explicitly confirms PAY-1's exact **release-blocker** label and null Jira resolution. **View blocker evidence for PAY-1** and collection time are displayed. This verifies link rendering, not 2.3.0 navigation; no click was reported. No target-content/classification disclaimer observation was supplied, so its live rendering remains unverified. The assistant did not independently inspect a browser or API response.

Browser-readable description endpoints, not executed by the assistant: `https://contextguard-dev.atlassian.net/rest/api/3/issue/PAY-1?fields=description` and the same path with `PAY-2`. Use the existing signed-in browser; do not use the saved API token. Inspect existing descriptions or app-rendered references without modifying them. No Confluence API request is proposed.

### PAY-1-only description edit — manual save and limited post-edit rendering verified

The user confirmed an existing same-site page titled **Template - Decision documentation**, URL **https://contextguard-dev.atlassian.net/wiki/spaces/SD/pages/229702/Template+-+Decision+documentation**. This is user-confirmed existence/title, not an assistant fetch or verification of its content, classification, approval, or relationship. The title does not classify it as a decision. The supplied URL matches this increment's supported URL form.

Before the edit, the user confirmed PAY-1's Description was **empty**, displaying **Edit description**, with no text, formatting, hyperlinks, or inline cards. The later screenshot report at **05/11/2026, 10:18:39** still showed that empty state, with release-blocker and Atlas Payments v4.2 present. The assistant explicitly confirmed it had not attempted an edit. The user's latest intended content superseded the earlier proposal containing the page title.

**Latest confirmed observation — user's manual-save report:** PAY-1 Description was manually saved as **one paragraph**, the words **Context reference** hyperlinked to the supplied URL. The equivalent Markdown representation is:

```markdown
[Context reference](https://contextguard-dev.atlassian.net/wiki/spaces/SD/pages/229702/Template+-+Decision+documentation)
```

The user also confirms **PAY-2 was not edited**. The later direct Jira inspection confirms the saved **Context reference** hyperlink, its supplied destination/page ID **229702**, and PAY-1 still having **release-blocker** and **Atlas Payments v4.2**. These are user-reported Jira observations, not an assistant write, browser interaction, or independent raw ADF read-back. No exact save time was supplied. **All-other-field/history preservation remains unverified.** The earlier page-title paragraph is not the reported saved content. Do not repeat or replace this manual edit.

**Assistant execution:** no edit was attempted or saved by the assistant; no authenticated browser/Jira connector was available. The saved API token was not used. The user performed the reported change manually in Jira. No deployment, scope/installation change, Confluence content creation/fetch, or target classification occurred through the assistant.

### Post-edit screenshot observations — 2026-11-05, collected 10:29:07

Evidence: the user's post-edit report and the attached local images **Screenshot 2026-11-05 at 10.29.56.png** and **Screenshot 2026-11-05 at 10.30.10.png**, visually inspected by the assistant. The screenshots are supplied artifacts, not an assistant-controlled live browser session. Capture filenames are distinct from the UI collection time. The earlier placeholder-only report was not counted as evidence; these actual observations now establish the limited results below.

| Visible result                           | What is verified                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release and visible coverage             | Atlas Payments v4.2, Unreleased; **2 visible issues loaded; 1 page retrieved; Jira reports no more visible results**. Visible-user scope only, not every issue in the release                                                                                                                |
| Collection window                        | First/latest page **05/11/2026, 10:29:07**. Issue, description and finding collection times shown also use **05/11/2026, 10:29:07**. Recorded exactly as displayed, without timezone or index-freshness inference                                                                            |
| PAY-1 positive reference                 | **1 supported reference in inspected description content.** This is the observed one-reference extraction/rendering happy path, not all supported ADF forms                                                                                                                                  |
| PAY-1 source                             | **Source issue PAY-1 · Jira description**, with description collection time                                                                                                                                                                                                                  |
| PAY-1 target rendering                   | **Open referenced page 229702 from PAY-1** and canonical relative destination **/wiki/pages/viewpage.action?pageId=229702**. The rendered page ID matches the user's Jira destination report; no link click/navigation is demonstrated                                                       |
| Literal relationship and basis           | **references**; **This hyperlink appears in the collected issue description.** No decision/requirement, implementation, approval or readiness relationship is inferred                                                                                                                       |
| Provenance display                       | **1 occurrence recorded in this issue description.** This verifies occurrence-count rendering, not duplicate merging or raw source-path parity                                                                                                                                               |
| PAY-2 no-reference control               | **0 supported references in inspected description content** and **No supported Confluence references in this collected description**; Source issue PAY-2 and description time shown. Labels **No labels**, resolution **Unresolved** displayed                                               |
| Extraction-limit disclosure              | Both details show **1000 document elements, nesting depth 24, and 200 hyperlink occurrences**. Disclosure rendering only; reaching a limit was not tested                                                                                                                                    |
| Target-content/classification disclaimer | **Target content was not collected; target classification is unverified. Page access is not verified.** Visible in both provided details views; no target access/content or classification was tested                                                                                        |
| Freshness disclosure                     | Retrieval-time/search-lag scope text is visible; PAY-2 details explicitly show **Collection time does not guarantee Jira index freshness**. This verifies copy rendering, not actual index freshness                                                                                         |
| Blocker/control result                   | **2 evaluated · 0 not evaluated · 2 retrieved visible issues**, one **Unresolved release blocker: PAY-1**, severity **critical**, explanation/action, evidence control and time rendered. PAY-2 is the evaluated nonmatch with no finding. PAY-1 details show release-blocker and Unresolved |
| Errors                                   | No error banner is visible in the supplied screenshots. This does not assert absence of hidden, console, network or other errors                                                                                                                                                             |

The user's reported post-edit refresh produced a newly displayed collection and reference result; this verifies only the observed success outcome, not loading transitions, overlap/failure behavior, cancellation or index consistency. No source/issue/target/evidence navigation, multiple-reference selection, missing/malformed/partial evidence, unsafe-link handling, multi-page behavior, or all-other-field preservation was demonstrated. A displayed navigation control is not a tested interaction. No readiness verdict/score is visible in these views; no release-risk completeness claim follows.

The **10:07:03 pre-edit no-reference baseline** remains separate historical evidence. The new **10:29:07** result does not establish comprehensive live validation or close the remaining local/live gaps above. This update changes documentation only: no code, deployment, scopes, installation, Jira/Confluence edit, content fetch or cleanup.

## Documentation and planning review — 2026-11-04 (before this implementation)

- Landing-route investigation closed as **“Navigation workaround verified; root/default-home redirect unresolved.”** [Support draft](docs/ATLASSIAN_SUPPORT_LANDING_REDIRECT.md) retained, not submitted. Historical bug reports are related references only, not a confirmed diagnosis. No service-management space, group membership, app removal, subscription, permission, homepage, PAY data, or Forge installation change was made.
- Reconfirmed the existing 2.2.0 manual record below: refresh success at displayed collection time **04/11/2026, 16:22:57** retained one critical PAY-1 finding; **View blocker evidence for PAY-1** opened the correct issue. Positive finding/content rendering is live-verified on the user's report and PAY-2 is the live-observed nonmatching control. Only the initial single-page happy path is complete; the user's repeated confirmation does not extend verification to other scenarios.
- Reviewed current source/tests again against all four gap areas. Latest existing local run: **137 pass across 7 files**, all Jira/bridge calls mocked; no runtime or test changes since that run. Raw API field parity, missing required evidence, multi-page retrieval, and refresh failure/stale-evidence handling remain **unverified live**. The detailed report identifies existing fixture coverage and specific missing regressions separately.
- [Gap report and next feature proposal](docs/CONTEXT_COVERAGE_AND_NEXT_INCREMENT.md): recommended one selected same-site Confluence reference from a retrieved Jira issue's description, with explicit **references** semantics, source evidence, collection time, and unavailable/partial states, under existing `read:jira-work`. The relationship proves only that a hyperlink occurs in collected Jira evidence; target decision/requirement classification and any stronger relationship remain unverified. This was a smaller explicit-link prerequisite to the roadmap's full Confluence/drift phases. It was proposed only at that review; subsequent implementation and approved development 2.3.0 deployment are recorded above. New functionality remains live-unverified.
- Documentation/planning only. Current deployment remains development **2.2.0**; no code, test, dependency, manifest, deployment, installation, or Jira content changes were made during this review.

## Resume verification — 2026-11-04

- Confirmed commit `e933b40` (`feat: first commit`) includes the explicit `contextguard-dev.atlassian.net` installation target in the package script and documentation. The working tree was clean at the start of this verification.
- Reran `npm run check` using Node.js 24.22.2 and Forge CLI 15.0.0: ESLint, formatting, 43 tests, TypeScript, and the frontend build pass.
- Aligned the Node engine requirement in `package.json` and `package-lock.json` with Forge CLI 15's minimum patches for the project's supported Node 22/24 lines.
- The user subsequently registered `contextguard` in the **ContextGuard Development** Developer Space and accepted the displayed terms. `manifest.yml` now contains app ID `ec18e41f-f0a3-47ca-82c7-2c149df539f0`.
- Forge lint passes with no issues. The first deployment attempt failed during packaging because the root TypeScript config disabled emission; this was fixed, all 43 tests and local checks were rerun successfully, and development deployment then succeeded as Forge app version **2.0.0**.
- With explicit user approval, installed the deployed development build on `contextguard-dev.atlassian.net` with only `read:jira-work`. Forge installation readback confirms it is up to date. Automated browser checks were blocked at installation time. The user subsequently verified project navigation, ContextGuard rendering, the empty state, fix-version discovery/selection, live issue retrieval, and basic issue-field rendering manually in Atlas Payments (PAY). The 2.2.0 Refresh issues success path is now manually verified; refresh failure handling remains unverified live.
- Subsequently executed the explicitly approved Jira context-details deployment: Forge reported **Deployed**, app version **2.1.0**, environment **development**, exit code **0**. No scope, install/upgrade, Jira content, staging, or production changes were performed. The user live-verified the 2.1.0 UI observations recorded below. Later 2.2.0 reports verify the limited coverage display, PAY-1 blocker evidence navigation, and refresh success; raw API field parity, missing-evidence behavior, multi-page retrieval, and refresh failure handling remain unverified live.
- Subsequently executed the explicitly approved first blocker-rule deployment: Forge reported **Deployed**, actual app version **2.2.0**, environment **development**, exit code **0**. Build/TypeScript and deployment lint passed. No scopes, installation, dependencies, Jira data/labels, staging, or production changes were made during deployment. The user's later manual reports complete the initial single-page happy path: baseline nonmatch, positive PAY-1 detection/content/evidence rendering, correct blocker evidence navigation, refresh success, and live-observed PAY-2 nonmatching control. This is not comprehensive live validation; the explicit unverified scenarios are recorded below.

## Phase 1 — Forge foundation (implementation complete; live acceptance partially complete)

### Separate live Refresh issues check — success path manually verified

Status: **success path manually verified** on development **2.2.0**, followed by reported 2.3.0 refresh observations. The historical 2.2.0 interaction updated time to **04/11/2026, 16:22:57**, retaining one PAY-1 finding. The 2.3.0 post-edit screenshots show successful collection/result rendering at **05/11/2026, 10:29:07**. These displayed timestamps do not establish timezone or index freshness. Refresh failure, access-loss and stale-response behavior remain **unverified live**. The separate **Refresh release list** single-release reset/reselection happy path is now live-verified on the user's report below; do not conflate the two controls.

- [x] Initialise local `contextguard` Forge app source.
- [x] Confirm Forge login and record the user-selected installation target: `contextguard-dev.atlassian.net`.
- [x] Register its real app ID in the ContextGuard Development Developer Space.
- [x] Configure TypeScript, ESLint, Prettier, package scripts, and a separate Git repository on `main`.
- [x] Create a Custom UI Jira project page, resource, resolver, and minimum read scope.
- [x] Implement fix-version and release-epic selection.
- [x] Implement and locally test invoking-user issue retrieval and release-project access validation.
- [x] Handle loading, empty, error, and permission-denied states.
- [x] Pass automated checks and local manifest validation.
- [x] Pass full Forge lint (no issues found).
- [x] Deploy to the Forge development environment (foundation 2.0.0, context-details 2.1.0, blocker-rule 2.2.0, current description-reference build 2.3.0).
- [x] Install on `contextguard-dev.atlassian.net` in the Forge development environment with only `read:jira-work`, after explicit user approval.
- [x] Verify project navigation in Atlas Payments (PAY), based on the user's manual browser report.
- [x] Verify ContextGuard page rendering with the Dev badge, based on the user's manual browser report.
- [x] Verify the "No releases found" empty-state rendering, based on the user's manual browser report.
- [x] Complete the approved minimal test-data creation: version `10000` and Tasks PAY-1/PAY-2, with saved-field verification based on the user's manual browser results.
- [x] Verify Jira project-page rendering, based on the user's manual end-to-end browser report.
- [x] Verify fix-version discovery and selection: Atlas Payments v4.2, Unreleased.
- [x] Verify live issue retrieval for that version: "2 visible issues loaded", PAY-1 and PAY-2.
- [x] Verify basic issue-field rendering: the approved summaries, Task types, To Do statuses, and an owner displayed for each issue (owner identities not supplied).
- [x] Manually verify the Refresh issues success path on development 2.2.0: displayed timestamp 04/11/2026, 16:22:57, with exactly one critical PAY-1 finding retained. Refresh failure handling remains unverified live.
- [x] Manually verify **Refresh release list** for the single-release happy path: selection/old table cleared, Atlas Payments v4.2 · Unreleased available exactly once, reselection retrieved PAY-1/PAY-2. User-reported resulting collection time **05/11/2026, 11:07:47**, PAY-1 blocker retained. Other list/error/pagination scenarios remain unverified live.
- [x] Manually verify **PAY-1 in the table's Issue column** opens the corresponding PAY-1 Jira issue, based on the user's explicit confirmation. Exact URL and tab behavior not reported.
- [x] Manually verify **PAY-2 in the table's Issue column** opens the corresponding PAY-2 Jira issue, based on the user's explicit confirmation. Exact URL and tab behavior not reported. Neither check substitutes an evidence/source/target control.
- [ ] Review the **current deployed ContextGuard frame/assets and browser console** for the intended frontend secret boundary, recording scoped observations/limits rather than a global no-secrets claim.
- [ ] Live-verify epic root/immediate-child selection/retrieval using existing accessible data if available; otherwise retain the limitation.
- [ ] Live-verify permission filtering/denied access/API failures only if safely observable with existing permissions/conditions; do not introduce failures or access changes.
- [ ] Live-verify multi-page retrieval using existing naturally paginated data if available; current PAY evidence is one page.
- [ ] Live-verify an empty selected release only if an existing accessible one is available; the historical empty selector is a different state.

### Consolidated Phase 1 manual verification — 2026-11-05

Evidence source: the user's explicit consolidated manual confirmation for the existing development installation. The following limited live checks are complete:

1. **Refresh release list** clears the selection and previous issue table.
2. **Atlas Payments v4.2 · Unreleased** remains available **exactly once**.
3. Reselecting it retrieves **PAY-1 and PAY-2**.
4. Clicking the **PAY-1 table issue-key link** opens the corresponding PAY-1 Jira issue.
5. Clicking the **PAY-2 table issue-key link** opens the corresponding PAY-2 Jira issue.

The resulting issue collection time is **05/11/2026, 11:07:47**, with the **critical PAY-1 blocker preserved**, as reported. Exact navigation URLs, same-tab/new-tab behavior, navigation times and other destination fields remain unreported. These table controls are not evidence/source/Confluence controls.

**Bounded browser observation:** the user identified the ContextGuard Forge iframe through its **document, div#root and h1 ContextGuard**, then selected its `_ctx_…` JavaScript context. Selected context only, all log levels and an empty text filter are confirmed. **No console messages were visible at screenshot capture**, with the earlier capture time reported as **05/11/2026, 11:08:11**. This establishes the reported app-document identification and scoped point-in-time console observation, not a complete parent-frame/bridge review or credential-boundary pass. The subsequent Sources-tree filename observations are recorded below; no response contents or Network statuses have been supplied.

| Evidence category                       | Current record                                                                                                                                                                                                                          |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deployed-browser observations           | Five functional checks; iframe/document/root/heading identification; selected-context settings/empty console at capture; displayed collection time/blocker; subsequent Sources-tree JS/CSS filenames and truncated document entry below |
| Local build/source/configuration review | Earlier local asset scan and build artifact names; source/config review of frontend resource/bridge calls and backend invoking-user requests. These do not identify what the browser currently serves                                   |
| Inconclusive / still pending            | Document HTML/resource relationship, Network statuses and response contents, unobserved additional chunk, byte/build matching, parent-frame/bridge review, credential-boundary review and any broader security conclusion               |

**Guided asset review — Sources-tree result received, 2026-11-05.** The user reports the following under the identified ContextGuard frame in **Sources → Page**:

| Resource                    | Actual reported observation                                                                                                              |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Document entry              | Visible entry beginning `_ctx_…`; full name truncated. No document named `index.html` visible. No complete document name or URL inferred |
| JavaScript                  | `assets/index-CnWAcdwK.js` visible                                                                                                       |
| CSS                         | `assets/index-NztM-Td8.css` visible                                                                                                      |
| Additional JavaScript chunk | `assets/index-Dcm2Ikgd.js` not visible in this Sources tree; no missing-resource, 404 or deployment failure inferred                     |

These are **Sources-tree observations only**, not Network response/status or credential-review results. The visible JS/CSS names match earlier local-build expectations by basename only; that is not byte equality, proof of full build identity, reviewed HTML references or a security pass. The user explicitly has not verified Network response statuses or reviewed file contents for the credential boundary.

**Document-content checkpoint result — user's report and screenshot captured 2026-11-05, 11:33:04:** the user again supplies `index-CnWAcdwK.js` and `index-NztM-Td8.css` and reports that readable HTML is not displayed. The assistant inspected the supplied **Screenshot 2026-11-05 at 11.33.04.png**: it shows the Sources → Page navigator with those two asset files under the ContextGuard frame and a highlighted `_ctx_…` document entry. The screenshot does not show an HTML/editor content pane. **No document `<title>` text, script/stylesheet HTML attributes, response contents or Network status is verified.** This does not prove an absent HTML resource, a document-load failure, or a security issue. Opaque context identifiers are not reproduced or decoded.

**Network asset observations — user reports received 2026-11-06:**

| Name               | Status | Type       |
| ------------------ | ------ | ---------- |
| index-CnWAcdwK.js  | 200    | script     |
| index-NztM-Td8.css | 200    | stylesheet |

Record these exact row values as user-reported deployed-browser observations. No request timestamp, cache source, complete URL, initiator/frame association, byte integrity or credential review was supplied. The 200 rows do not prove fresh origin fetches, reviewed content or a security pass. CSS status/type is reported, not CSS content review; document/HTML content and resource relationships remain inconclusive.

**Additional-chunk Network checkpoint — user report received 2026-11-06:** filtering the existing recording for **index-Dcm2Ikgd.js** produced **no matching row**. This means only unobserved in that capture, consistent with the earlier Sources-tree report. No request/status/type/content, missing file, load error, 404, cache explanation or deployment failure is inferred. Do not force-load the chunk or fetch a guessed URL; its content remains outside the observed review scope.

**Entry-script Response checkpoint — user report received 2026-11-06:** the user reports **“JavaScript/code visible”** for the selected **index-CnWAcdwK.js** Response view. This confirms reported response readability only; no content inspection, byte/build identity, credential-boundary pass or absence of secrets is established. CSS content, document/HTML relationships and the additional chunk remain unreviewed.

**Entry-script marker-search results — user reports:** following the Sources current-file search instructions for **index-CnWAcdwK.js**, the user separately reports **0 matches** for **FORGE_API_TOKEN**, **0 matches** for **FORGE_EMAIL**, **0 matches** for **apiToken**, **0 matches** for **api_key**, **0 matches** for **private_key**, **0 matches** for **BEGIN PRIVATE KEY**, **0 matches** for **Authorization**, **0 matches** for **Bearer followed by one space** and **0 matches** for **Basic followed by one space**. The apiToken, api_key, private_key, BEGIN PRIVATE KEY, Authorization, Bearer-prefix and Basic-prefix results were reported on 2026-11-07. The user also reports **4 matches** for **password** on 2026-11-07; the user subsequently supplied the first match’s surrounding input-type table. The assistant classified that excerpt as **input/form handling**: `password` is an HTML input-type key with boolean `!0` (true), alongside other input types. No credential value appears in this excerpt; no package attribution or full-file security conclusion is inferred. The user then supplied match **2 of 4**: a function checking an element’s node name/type against text-like input types (including password), textarea and contentEditable. The assistant classified this supplied excerpt as **input/form handling**; no credential value appears in it. The user supplied match **3 of 4**, classified as **URL validation/property access**: the condition reads parsed URL username/password properties and rejects URLs containing either, as well as non-HTTPS URLs. No credential value appears in this supplied excerpt; no runtime or whole-application security conclusion is inferred. The user supplied match **4 of 4**, also classified as **URL validation/property access**: the site-origin check rejects non-HTTPS URLs, embedded username/password, a non-root path, query or fragment. No credential value appears in this excerpt. All four supplied password-match excerpts are now classified (two input/form-handling and two URL-validation occurrences); this does not establish runtime safety or absence of credentials elsewhere. This completes the ten planned literal-marker searches for this entry script only, not a full content review, proof of absent credentials, or a credential-boundary pass. Only category/count reports were requested. The user supplied all four password-match excerpts; no sensitive credential value is present in those excerpts. No search timestamps are inferred.

**Local source inspection for the next checkpoint — 2026-11-07:** `src/frontend/hooks/useReleaseContext.ts` calls the public resolver name `getReleaseIssues`; `src/frontend/api.ts` imports Forge bridge `invoke` and passes the resolver name/payload to it. The reviewed manifest maps the frontend resource to `static/frontend/build` and retains only `read:jira-work`. This read-only local inspection selects a browser search marker; it does not establish served-file equality, deployed bridge behavior, or a credential-boundary pass. No code/configuration change, build or deployment was performed.

**Resolver-name browser search — user report received 2026-11-07:** The user reports **2 matches** for the literal **getReleaseIssues** in the same entry-script current-file search. The user subsequently supplied one occurrence showing `Ao` called with the literal resolver name and an object containing **release** (a variable) and **nextPageToken** (a property reference). No runtime values or credential literals appear in the supplied call. The release variable’s contents and the helper’s implementation are not shown in that call-site excerpt. The surrounding excerpt includes an active-generation guard, issue-ID deduplication and coverage merging; this is static excerpt inspection only, not live verification of pagination, races, request contents or bridge behavior. The user then supplied a distinct occurrence calling `Ao` with **release: { kind, id }**, followed by active-generation-guarded success/error handlers. No pagination argument or credential literal appears in this call excerpt. Both supplied call sites are now inspected as static excerpts; their runtime values and runtime bridge behavior remain unverified by this review. No Find-bar occurrence numbering, pagination success, stale-response success or credential-boundary pass is inferred.

The user subsequently reports **1 match** for **function Ao** in the same entry-script current-file search. The user then supplied the **Ao** definition: it awaits **pa.invoke(name, payload)**, unwraps an optional **body** envelope, maps an invocation exception to a fixed **UPSTREAM_ERROR** message, throws a client error for an unsuccessful result, and returns **data** for success. No direct HTTP request construction or credential value appears in this excerpt. This is static supplied-excerpt evidence only; the **pa** binding is not shown in that helper excerpt, and runtime response contents and bridge behavior remain unreviewed. It is not a credential-boundary pass.

**Local artifact locator — 2026-11-07:** a read-only inspection of the existing local entry artifact finds **pa=J0()**. This selects a formatted binding-search marker only; the browser binding, module identity and local/served byte equality are not thereby verified.

The user reports **1 match** for literal **pa =** in the pretty-printed entry-script current-file search. The user then supplied **var pa = J0();**. This statically binds **pa** to the return value of **J0()**. No credential value appears in this assignment; the factory’s exports, module identity and runtime behavior were not shown by that assignment alone. This agrees with the earlier local locator without proving local/served byte equality.

The user reports **1 match** for literal **function J0** in the same entry-script current-file search. The user then supplied the **J0** definition. The assistant classifies it as a **module re-export wrapper**: an initialization guard populates **qs**, marks it as an ES module, defines named exports and re-exports several other module factories via **\__exportStar**, then returns **qs**. No credential value or invoke implementation appears in this supplied excerpt. The module re-export structure is reviewed; exact invoke provenance, runtime behavior and the credential boundary remain inconclusive.

**Local export locator — 2026-11-07:** the existing local entry artifact has one assignment matching the identifier **Nn.invoke=**. Only this identifier/count was inspected to choose a formatted browser search marker; no browser assignment, module identity or byte equality is inferred.

**Review disposition — 2026-11-07:** stop the symbol-by-symbol trace at the inspected module re-export wrapper. No result was reported for the proposed **invoke =** search; it is not completed or required to continue documentation/planning. No credential value was observed in the supplied excerpts, but full frontend credential-boundary acceptance remains **inconclusive**. Parent-frame/runtime bridge review, document/CSS content, the unobserved chunk and full module/build identity remain unresolved. No further browser step is requested by the current phase-status review.

Epic selection/retrieval, permission filtering/denied access/API failures, multi-page retrieval and an empty selected release remain **unverified live** unless safely observed using existing data/permissions. Do not manufacture those cases. Confluence-description reference evidence remains separately recorded: the actual 10:29:07 post-edit screenshots verify its narrow one-reference rendering case, not untested reference interactions or full Phase 1 acceptance. Documentation only; no code, tests, build/deployment, scopes, installation, new data, or Jira/Confluence edits.

### Verification planning and documentation reconciliation — 2026-11-05

[DEVELOPMENT_SITE.md](docs/DEVELOPMENT_SITE.md) now distinguishes implemented, locally tested and live-observed behavior, removes stale claims that Atlas Payments v4.2 selection/issue retrieval are pending, and preserves the four explicit unverified branches: epic retrieval, permission/error behavior, multi-page retrieval and an empty selected release. Raw resolver traces remain an **optional diagnostic**, not a missing core feature or a replacement for those checks. No trace/status inspection is claimed.

The [exact read-only manual checklist](docs/PHASE1_READ_ONLY_VERIFICATION.md) covers release-list refresh (which resets selection), each table-key action, identifying the actual ContextGuard iframe/document and served assets, Console context/source attribution, and bounded secret-boundary review with pass/fail/inconclusive criteria. Expected 2.3.0 local build assets are `index-CnWAcdwK.js`, its referenced chunk `index-Dcm2Ikgd.js`, and `index-NztM-Td8.css`; no deployed URL/frame/binary identity is assumed from those names. The previous local scan, present source/configuration inspection and future deployed-browser observations remain separate evidence categories.

At planning time, browser inventory returned no connected apps/browsers and all three checks awaited actual user observations. The bounded Console observation alone completes no full review; subsequent explicit user confirmations below separately verify the release-list reset/reselection happy path and both table issue-key controls opening their corresponding Jira issues. No assistant browser interaction or deployed asset/credential-boundary review was performed. No code, tests, build, deployment, dependency, scopes, installation, permissions or Jira/Confluence data changes were made. Documentation formatting/diff checks only. Reference-feature screenshot evidence remains separately recorded; no untested interaction or evidence branch is promoted to verified, and Phase 1 is not marked wholly live-verified.

### Bounded deployed app-context Console observation — reported capture 2026-11-05, 11:08:11

Evidence source: the user's description of a deployed-browser screenshot captured **05/11/2026, 11:08:11**. No image was attached to this report and the assistant did not independently inspect the browser, frame, console or served assets. Record this as a **bounded reported app-context observation**, not a complete Console or credential-boundary pass.

| Reported observation        | Scope of evidence                                                                                                                                                                                                                                     |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selected context            | The user confirms identifying the ContextGuard Forge iframe by its document, div#root and h1 ContextGuard, then selecting its `_ctx_…` context. Served-asset identity and parent-frame/bridge review remain pending                                   |
| Console visibility/settings | All log levels enabled; text filter empty. **Selected context only** was enabled in the preceding settings check, as reported; not independently inspected by the assistant                                                                           |
| Visible console output      | **No messages visible in the selected app-context console at capture time.** This is a point-in-time scoped observation, not a demonstrated message-free reload/test interval or an all-context error/log review                                      |
| Displayed release/coverage  | **Atlas Payments v4.2, Unreleased; 2 visible issues loaded; 1 page retrieved**. No extra pagination or completeness result is inferred                                                                                                                |
| Displayed collection time   | **05/11/2026, 11:07:47**, distinct from screenshot capture time. The console-only report did not establish an action; the subsequent user report associates this time with release-list reselection below. No timezone or index freshness is inferred |
| Displayed blocker check     | **2 evaluated; 0 not evaluated**, with the **critical unresolved PAY-1 blocker finding still displayed**. No additional finding-count, PAY-2/reference state or field-preservation observation is inferred                                            |

**Explicitly still pending:** parent-frame/Forge-bridge review; served ContextGuard document/frame-to-asset matching and deployed-asset identification; and the intended credential-boundary review. Release-list reset/reselection and table-key navigation were not established by the original console-only report; separate later confirmations below now verify those narrow happy paths. The earlier local asset scan and source/configuration review remain separate evidence. An empty selected-context console does not prove no secrets are exposed, no errors exist elsewhere, or all relevant runtime branches are covered. No complete secret-boundary/Console pass or full Phase 1 sign-off is recorded.

All other local/live gaps remain unchanged, including epic retrieval, permission filtering/denied access/API failures, multi-page retrieval and an empty selected release. Reference-feature evidence remains the separately recorded 10:29:07 screenshots; this observation adds no new reference interaction or extraction verification. Documentation only; no new tests, code, deployment, scopes, installation or Jira/Confluence changes.

### Refresh release list — single-release reset/reselection happy path live-verified, 2026-11-05

Evidence source: the user's explicit manual confirmation for the existing development installation, not assistant browser execution or raw request capture. All three reported checks passed:

1. Clicking **Refresh release list** cleared the selected release and previous issue table.
2. **Atlas Payments v4.2 · Unreleased** was available **exactly once** in the refreshed release list.
3. Reselecting it successfully retrieved **PAY-1 and PAY-2**.

The user associates the resulting collection timestamp **05/11/2026, 11:07:47** with this reselection and confirms the **critical PAY-1 blocker remained displayed**. Preserve the time as reported without timezone/index-freshness inference. This verifies the single-release success/reset/reselection path only, not list pagination, other releases, failure recovery, loading transitions, concurrency or completeness beyond visible results.

The user reconfirms the selected ContextGuard app-context Console had **no visible messages at screenshot capture**, all levels enabled, empty text filter and Selected context only enabled. This is the same bounded observation described above, not a message-free whole test interval, parent-frame/bridge review, served-asset match or credential-boundary pass. The capture time remains **05/11/2026, 11:08:11** from the earlier report; it is not the collection timestamp.

**Still pending:** parent-frame/bridge review; served-asset identification; credential-boundary review; epic selection/retrieval; permission filtering/denied access/API failures; multi-page retrieval; and an empty selected release. Both table issue-key navigation checks are separately verified by the later confirmation below. Broader local/live reliability gaps and reference-feature untested interactions remain unchanged. Phase 1 is not wholly live-verified. This records actual user observations only; documentation update, with no code, deployment, scopes, installation or Jira/Confluence change.

### Table issue-key navigation — PAY-1 and PAY-2 live-verified, 2026-11-05

Evidence source: the user's explicit manual report for the existing development installation. These are the **Issue-column table controls**, not evidence buttons:

| Control actually tested                 | Reported result / verification status                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| PAY-1 in the issue table's Issue column | Opened the corresponding **PAY-1 Jira issue**; **live-verified on the user's report** |
| PAY-2 in the issue table's Issue column | Opened the corresponding **PAY-2 Jira issue**; **live-verified on the user's report** |

**Exact destination URLs, same-tab/new-tab behavior, navigation timestamps and additional destination-field comparisons were not reported and are not inferred.** Do not record expected `/browse/...` URLs from the checklist as observed URLs. These checks do not verify blocker/evidence/source controls, Confluence target navigation or any reference-selection interaction.

Together with the preceding confirmation, the following limited happy-path checks are complete: Refresh release list clears selection and old issue table; Atlas Payments v4.2 · Unreleased appears exactly once; reselection retrieves PAY-1/PAY-2; each table issue-key control opens its corresponding Jira issue. The bounded Console observation remains point-in-time and scoped, not a full Console/assets/credential review. No new console/error, field-preservation or reference-feature result is inferred from navigation success.

**Remaining Phase 1 live gaps:** parent-frame/bridge review; served-asset identification/frame matching; credential-boundary review; epic selection/retrieval; permission filtering/denied access/API failures; multi-page retrieval; and an empty selected release. Broader failure/stale-response coverage and existing local gaps remain open. Phase 1 is not marked wholly live-verified. Documentation only; no code, deployment, scopes, installation or Jira/Confluence change.

### Files created or changed

- Forge/build/tooling: `manifest.yml`, `package.json`, `package-lock.json`, `tsconfig.json`, Vite/Vitest/ESLint/Prettier configuration, `.gitignore`, `.env.example`.
- Backend: `src/index.ts`, Jira client/collector/transport types, context resolver, access checks, input validation, and safe typed errors.
- Frontend: React entry point, `App.tsx`, release selector, empty/error states, request-state hook, and responsive CSS using Atlassian reset/tokens.
- Tests: Jira fixtures, resolver/access/pagination cases, invoking-user transport cases, bridge envelope handling, and UI behavior.
- Documentation: `README.md`, `DECISIONS.md`, `SUBMISSION.md`, this checklist, and `docs/DEVELOPMENT_SITE.md`.
- The two original specification documents were not modified.

### Verification and how to test

From the project directory with `source .venv/bin/activate`:

| Check                                                                                 | Result                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Foundation `npm run check` (before context-details increment)                         | Pass: ESLint with zero warnings, Prettier, 43 tests, TypeScript, and frontend build                                                                                                                                                                                        |
| Latest recorded local test run                                                        | **325 passing tests across 20 files** in the latest full default check; the earlier Phase 2 checkpoint had 242 tests/14 files. Both unexplained failure episodes remain documented; all Jira/bridge calls mocked. The deployment-era 2.3.0 baseline had 216 tests/10 files |
| Installed `@forge/manifest` local validator                                           | Pass: `success: true`, no errors                                                                                                                                                                                                                                           |
| Root package/lockfile metadata comparison                                             | Pass                                                                                                                                                                                                                                                                       |
| Frontend asset scan for Forge credential variable names and backend `api.asUser` code | No matches                                                                                                                                                                                                                                                                 |
| `npm run forge:lint -- --environment development`                                     | Pass: no issues found                                                                                                                                                                                                                                                      |
| App registration                                                                      | Complete: real ID in manifest; ContextGuard Development Developer Space                                                                                                                                                                                                    |
| `npm run forge:deploy`                                                                | Pass: development version 2.3.0, exit 0; limited no-reference and one-reference screenshot results recorded separately; deployment is not comprehensive live verification                                                                                                  |
| `npm run forge:install`                                                               | Pass: installed in Jira on `contextguard-dev.atlassian.net`, development environment                                                                                                                                                                                       |
| `npm exec forge -- install list --json`                                               | Pass: development, major version 2 (Latest), status Up-to-date                                                                                                                                                                                                             |
| Project navigation / ContextGuard page / empty-state rendering                        | Verified by the user's manual browser report in Atlas Payments (PAY), with the Dev badge visible                                                                                                                                                                           |
| Minimal test-data creation / saved-field verification                                 | Complete by user's manual browser report: version `10000`, PAY-1, and PAY-2; both Task GETs returned HTTP 200 and all checks passed                                                                                                                                        |
| Jira project-page rendering / fix-version discovery and selection                     | Verified by the user's manual end-to-end app report: Atlas Payments v4.2, Unreleased                                                                                                                                                                                       |
| Live selected-version issue retrieval / basic issue-field rendering                   | Verified by the user's manual end-to-end app report: 2 issues; PAY-1/PAY-2; correct summaries, Task, To Do, owners displayed                                                                                                                                               |
| Development 2.2.0 baseline UI / blocker nonmatch / coverage display                   | User screenshot report: 2 visible issues, 1 page, no more visible results, No labels/Unresolved, 2 evaluated/0 not evaluated, no matching blockers; evidence/timestamps render; no verdict/score                                                                           |
| Refresh issues                                                                        | 2.2.0 success interaction verified; 2.3.0 post-edit issue-refresh screenshots collected 05/11/2026, 10:29:07. Failure handling unverified live; separate release-list reset/reselection verified in the next row                                                           |
| Refresh release list                                                                  | Single-release reset/reselection happy path live-verified by user: Atlas Payments v4.2 · Unreleased exactly once; PAY-1/PAY-2 retrieved at 05/11/2026, 11:07:47; critical PAY-1 finding retained. Broader branches unverified                                              |
| Backend request evidence                                                              | Successful live app read path reported by user; raw resolver traces/statuses not independently inspected by assistant                                                                                                                                                      |

Behavior checks cover cross-project rejection, missing Browse Projects permission, malformed/JQL-injection IDs, cursor pagination and incomplete pages, user-context calls, safe errors, empty results, navigation, refresh after access loss, and late responses after switching releases. These are fixture tests, not deployed integration tests.

### Installation verification — 2026-11-04 (historical installation-time results)

- Installed the Forge development build (version **2.0.0** at installation time) in Jira on **contextguard-dev.atlassian.net**. The consent prompt requested only `read:jira-work`, matching the user's explicit approval. No additional scopes were requested or granted.
- The CLI reported `Install in Jira complete!`. Installation ID: `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3`. Independent `forge install list --json` readback returned one installation: environment `development`, product `Jira`, major version `2 (Latest)`, app version `2`, status `Up-to-date`. No staging or production Forge installation was performed.
- The CLI displayed a warning that the target was a production site. The exact site was user-approved, and the command and subsequent readback confirmed the Forge environment was **development**. The warning did not change the requested scope or Forge environment.
- Browser verification is **blocked**. The browser inventory was empty, and the in-app browser was unavailable. When offered an alternate local browser, the user selected **Stop after installation and report verification blocked**. No further browser verification was attempted.
- Jira page loading, fix-version/epic release selection, live issue retrieval, and runtime user permissions remain **unverified**. Installation reported no configuration or permission errors; runtime configuration and permission errors cannot be assessed without invoking the installed page.
- A read-only `forge logs --environment development --since 30m --limit 20` query returned no entries. This does not establish runtime success or the absence of permission errors.
- No Jira content was created, modified, or deleted during verification. No test versions, epics, issues, comments, or projects were seeded.
- **Historical installation-time assessment, superseded by later work:** Phase 1 then awaited live Jira acceptance and Phase 2 had not started. Current status: Phase 1 implementation complete/live acceptance partially complete; Phases 2 and 3 partially implemented, as detailed in the reconciliation and current checklists.

### Manual Jira verification and implementation review — 2026-11-04

- Evidence source: the user reported opening ContextGuard inside Atlas Payments (PAY), seeing the Dev badge, and seeing "No releases found" with "Add a fix version or an epic in this Jira project, then refresh the list." Project navigation, page rendering, and empty-state rendering are verified on that basis; the assistant did not independently inspect a live browser or screenshot.
- The initial empty-state observation and direct REST read-back established rendering and saved data separately. The subsequent manual end-to-end app result below establishes fix-version discovery/selection and live issue retrieval on the basis of the user's report; raw resolver request traces were not independently inspected by the assistant.
- Source review: release discovery checks invoking-user Browse Projects access, lists non-archived project versions, and adds issues whose issue type has hierarchy level 1. A fix version does not require any linked issues to appear in the selector. Released versions are also listed; the proposed minimal test uses an unreleased, non-archived version.
- Source review: selecting a version validates its project membership, then searches `project = <projectId> AND fixVersion = <versionId> ORDER BY key ASC`. It requests summary, status, issue type, assignee, and update time. Jira supplies issue IDs/keys and workflow status; an unassigned owner is supported. Epics, sprints, dates, labels, acceptance criteria, descriptions, and custom risk fields are not required by this Phase 1 path, unless PAY separately requires fields for issue creation.
- Source review: non-2xx Jira responses throw typed errors (401/403 permission denied, 404 unavailable, 429 rate limited, other failures upstream). Resolver failures return `ok: false`; the bridge rejects these results; the UI shows an error and suppresses the empty state. Failure of epic discovery also fails the release-list request instead of silently returning only versions.
- Added 13 local regression cases covering release-source failures, selected-version issue-fetch failures, and error UI states instead of empty states. All 56 tests pass across 4 files. This is local verification, not a live induced-failure test on Jira.
- The user supplied complete PAY Task create metadata: project ID `10000`, Task ID `10001`, all 16 fields returned, and only `project`, `issuetype`, and `summary` required. There are no required custom fields. `fixVersions` is available, optional, and supports set/add/remove; its allowed-values list was empty before Stage 1 version creation. A refreshed metadata response has not been supplied. Priority defaults to Medium (`3`); an assignee default exists but its value was not returned. Description and labels are optional. These facts are based on the user's browser results, not independent assistant API access.
- **Stage 1 complete, based on the user's manual browser results:** the user explicitly approved and executed the version request once. Creation returned HTTP **201**, version ID **`10000`**, name **Atlas Payments v4.2**. Read-back returned HTTP **200** and `Matches all approved version properties: true`, confirming project ID `10000`, `released: false`, and `archived: false`. Do not recreate this version. This verifies the user's direct Jira REST operation, not ContextGuard's Forge resolver.
- **Stage 2 complete, based on the user's manual browser results:** the user explicitly approved both exact Task requests and subsequently reported successful read-only verification of **PAY-1** (`Implement instant refund validation`) and **PAY-2** (`Review refund processing requirements`). Each GET returned HTTP **200**; `issueKey`, `project`, `issueType`, `summary`, `fixVersions`, and `all checks passed` were all **true**. The checked fields match PAY/project ID `10000`, Task/issue type ID `10001`, the corresponding approved summary, and exactly version ID `10000`. Priority and assignee were omitted from the creation requests, preserving their existing defaults; their resulting values were not part of these reported verification checks. Creation response statuses and numeric issue IDs were not supplied in this report and are not assumed.
- **Minimal test-data creation and saved-field verification are complete.** Do not recreate the version or either Task, or create additional data. The initial direct REST verification is distinct from the subsequent end-to-end app verification recorded below.
- **Manual end-to-end ContextGuard verification passed:** the user reported that ContextGuard displays fix version **Atlas Payments v4.2**, state **Unreleased**, and **"2 visible issues loaded"**. The table displays **PAY-1 — Implement instant refund validation** and **PAY-2 — Review refund processing requirements**, both **Task**, both **To Do**, with an owner displayed for each. Jira project-page rendering, fix-version discovery/selection, live selected-version issue retrieval, and basic issue-field rendering are verified on this evidence. No owner identity or numeric issue ID is inferred.
- **Historical initial report:** Refresh issues was then unverified because only the visible button had been reported. The subsequent 2.2.0 manual interaction report below verifies the refresh success path. Epic selection, live pagination, permission-denied/error scenarios, and refresh failure handling remain unverified. Local fixture coverage does not substitute for those live checks.
- **Verification boundary:** risk analysis, confidence scoring, decision drift, Confluence, Bitbucket, Teamwork Graph, Rovo, and MCP are not live-verified. Their implementation status is listed below; the Jira issue table does not compute release readiness.
- Changed-test ESLint, TypeScript, repository formatting, and `git diff --check` passed at that initial review, when runtime source was unchanged. The subsequent context-details implementation, deployment, and limited live UI observations are recorded below.
- No Jira data was created or changed by the assistant, no app deployment or reinstall was performed, and the manifest still requests only `read:jira-work`.

### Known gaps and next step

- The development installation and the user's manual end-to-end fix-version read verification are complete on `contextguard-dev.atlassian.net`. The existing version `10000` and Tasks PAY-1/PAY-2 suffice for live checks of the locally implemented Jira-only increment after approved deployment; no further demo data is authorized. The assistant still has no connected browser or independently inspected live request traces.
- The initial **single-page blocker-rule happy-path validation is complete**, based on the user's manual reports: baseline nonmatch, positive PAY-1 detection/content, blocker evidence navigation, Refresh issues success, and the PAY-2 nonmatching control. This is not comprehensive live validation. Raw API field parity, missing-evidence behavior, multi-page retrieval, refresh failure handling, and additional access/error QA remain unverified live. Full Phase 2 acceptance is incomplete. No further Jira edits, cleanup, or deployment are authorized by the documentation update.
- The user upgraded the project to Forge CLI 15.0.0. Node.js 24.22.2 is available via nvm; use that runtime rather than the older system Node.
- Optional Forge CLI usage analytics was disabled locally for unattended checks. The user confirmed successful login and accepted the Developer Space terms; authenticated Forge lint and the development deployment now pass.
- The 2026-11-03 audit snapshot, before the user's CLI 15 update, reported 53 dependency findings: 3 low, 28 moderate, 19 high, 3 critical. The runtime-only audit reported 9 findings (4 moderate, 5 high, 0 critical). Counts need refreshing for the updated toolchain. Atlassian SDK/tool dependencies retained upstream advisories; audit-proposed breaking downgrades/overrides were not applied blindly. Dependency security remains a gap before production/MVP sign-off. Reproduce with `npm audit` and `npm audit --omit=dev`.

### Context-collection and risk inventory — 2026-11-04

Reviewed `docs/implementation_plan.md`, the current source/tests, and the phase guidance in `docs/codex_implementation_prompt.md`. The initial review had 56 passing tests; context-details checks subsequently had 97. The blocker increment has 137 passing local tests across 7 files and is deployed as development 2.2.0. The user has live-verified the reported 2.1.0 details and the limited 2.2.0 single-page happy path, including positive detection/content, blocker evidence navigation, successful refresh, and the PAY-2 nonmatching control. Broader scenarios remain unverified live.

| Component                                                                              | Implementation and local verification                                                                                                                                                                                                                                                                  | Live verification                                                                                                                                                              |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Jira release discovery                                                                 | `jira.client.ts` / `jira.collector.ts`: non-archived versions, hierarchy-level-1 epics, pagination; resolver and transport fixture tests                                                                                                                                                               | Fix-version path verified by user; epic path not live-verified                                                                                                                 |
| Jira release issue reads                                                               | Project-scoped fix-version search or epic root/immediate children; version/epic membership validation; basic issue mapping; tests for scope, access, malformed input, pagination, and safe errors                                                                                                      | Selected fix version and PAY-1/PAY-2 verified by user                                                                                                                          |
| Shared context types                                                                   | Phase 1 `ReleaseSelection`, `ReleaseOption`, `ReleaseIssue`, and page/error types exist; exercised by collector/resolver/UI tests                                                                                                                                                                      | Basic fields rendered in the user's app report                                                                                                                                 |
| Frontend context handling                                                              | Release selection, issue table/links, loading/empty/error states, refresh hook, pagination/deduplication, late-response suppression; fixture tests                                                                                                                                                     | Discovery/selection/table and refresh success verified; PAY-1 blocker evidence navigation manually verified; multi-page/failure paths unverified live                          |
| Jira context-details increment                                                         | Locally implemented/tested: labels and resolution knowledge states, Jira evidence links, per-issue collection time, visible-page coverage, and compact expandable details. Reporter/owner identity model, descriptions/acceptance criteria, comments, linked blockers/dependencies remain out of scope | Reported details/single-page coverage and PAY-1 blocker evidence navigation verified; raw API parity, missing-evidence, multi-page and other evidence controls unverified live |
| Normalized multi-source `ReleaseContext`, `Person`, `EvidenceLink` and source coverage | Not implemented; issue URLs and `collectedAt` exist but are not the planned shared evidence/context model                                                                                                                                                                                              | Not verified                                                                                                                                                                   |
| Snapshots / storage / grouped context map                                              | Not implemented; no persistence or source freshness/degradation framework. Jira per-issue collection times and page coverage now exist locally; no persistent snapshots or multi-source freshness framework exists                                                                                     | Not verified                                                                                                                                                                   |
| Confluence / Bitbucket / Teamwork Graph collectors                                     | No collector source or tests exist                                                                                                                                                                                                                                                                     | Not verified                                                                                                                                                                   |
| Risk rules / engine / scoring                                                          | First exact-label/null-resolution blocker rule and compact findings UI implemented/tested locally. Full engine, linked blockers, other rules, scoring, and confidence calculation not implemented                                                                                                      | Development 2.2.0 initial single-page positive/nonmatch happy path verified by user; no comprehensive risk/scoring verification                                                |
| Drift / Rovo / MCP                                                                     | No implementation or tests exist in current source/manifest                                                                                                                                                                                                                                            | Not verified                                                                                                                                                                   |

### Jira-only context-details increment — deployed as 2.1.0; UI observations live-verified

The user authorized this increment separately from the then-pending live Refresh issues check; that pending check did not block local development. The user subsequently approved the exact development-only deployment, which succeeded as **2.1.0**. A later manual report verifies only the 2.2.0 refresh success path, as recorded below.

**Manual UI verification of 2.1.0, reported by the user on 2026-11-04:** PAY-1 and PAY-2 render the expected summaries, with both context-details sections expanded. Both display **Labels: No labels** and **Resolution: Unresolved**. Issue-specific evidence links and collection timestamps render for both issues; status and owner remain visible. These UI observations are **live-verified on the user's screenshot report**, not independently inspected by the assistant.

At the time of that 2.1.0 report, **live-unverified**: evidence-link navigation; labels/resolution parity with raw Jira values; coverage metadata (not visible in that screenshot); Refresh issues behavior; missing-field and multi-page scenarios. The subsequent 2.2.0 report below verifies the limited single-page coverage UI, not multi-page behavior. Rendering "No labels" and "Unresolved" does not itself verify the raw Jira values.

Implemented locally:

- Preserve the existing enhanced-search fields (`summary`, `status`, `issuetype`, `assignee`, `updated`) and add only `labels` and `resolution` to that read request. Project scoping, `api.asUser()`, Browse Projects/release-membership checks, pagination validation, and safe API errors remain intact.
- Extend `ReleaseIssue` with typed labels/resolution knowledge states, a Jira issue evidence link, and per-issue collection time. Explicit `labels: []` becomes an available empty array; explicit `resolution: null` becomes an available unresolved value. Missing and malformed fields remain unavailable with separate reasons; invalid mixed arrays are not filtered into apparent emptiness. Absent/malformed owners are unavailable rather than silently unassigned. Returned status category is preserved without inferring completion from display names.
- Add visible-release coverage: whether retrieval started at page one, pages retrieved, unique issues loaded, whether another cursor remains, and first/latest page collection times. Deduplicate by issue ID within and across pages. A later duplicate replaces the earlier observation and retains its own collection time. These are user-filtered observations, not a release/project total or atomic snapshot; missing/failed pages do not become complete coverage.
- Keep the release selector and table, with an expandable context-details block per issue. Show "No labels" only for an explicitly empty array, "Unresolved" only for explicit null, and unavailable copy otherwise. Show Jira evidence navigation, collection times, loaded/page counts, and continuation status. No readiness verdict, confidence score, or placeholder success for another source is displayed.

Changed files:

- Backend: `src/backend/collectors/jira.client.ts`, `jira.collector.ts`, `jira.types.ts`, new `jira.normalization.ts`.
- Shared types: `src/shared/types/release.ts`.
- Frontend: `src/frontend/App.tsx`, `src/frontend/hooks/useReleaseContext.ts`, `src/frontend/styles/global.css`, new `src/frontend/components/IssueContextDetails.tsx`.
- Tests: `tests/frontend/App.test.tsx`, `tests/resolvers/context.test.ts`, `tests/resolvers/jira.client.test.ts`, new `tests/resolvers/jira.normalization.test.ts`.
- Documentation: `README.md`, `DECISIONS.md`, `IMPLEMENTATION_STATUS.md`.

| Requested local check                             | Actual result (Node 24.22.2 / Forge CLI 15.0.0)                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `npm run test`                                    | Pass: 97 tests across 5 files, including empty-page/continuation coverage and final fixture cleanup |
| `npm run typecheck`                               | Pass; also rerun by the build script                                                                |
| `npm run build`                                   | Pass: TypeScript and Vite frontend build                                                            |
| `npm run lint`                                    | Pass: ESLint, zero warnings                                                                         |
| `npm run forge:lint -- --environment development` | Pass: No issues found; authenticated lint only, no deployment                                       |
| `npm run format:check` / `git diff --check`       | Pass; final status-document formatting checked separately                                           |

Coverage includes known/empty/null/absent/malformed fields, evidence URL escaping and navigation, status-name non-inference, unavailable owner data, PAY-style fix-version retrieval, per-page and cross-page deduplication, collection windows, continuation-page scope, failed pagination, refresh replacement/access loss, selection changes, late page responses, and existing safe error behavior. All Jira/bridge test calls are mocks. These checks do not verify the new fields in deployed Jira, live refresh behavior, or full pagination under changing permissions.

Boundaries: `manifest.yml`, package files, access-control/resolver routing, app identity, and installation are unchanged. Only `read:jira-work` is declared. No packages, Jira content, other-source collectors, snapshots/storage, risk/scoring, drift, Rovo/MCP, embeddings, or LLM integration were added. Existing version `10000` and PAY-1/PAY-2 suffice for subsequent live checks. Only the explicitly approved development deployment was executed; no install/upgrade command or staging/production deployment was run.

Exact deployment **approved and executed on 2026-11-04**:

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source /Users/ohm/.nvm/nvm.sh
nvm use 24
source .venv/bin/activate
npm run forge:deploy
```

The existing script expanded to `npm run build && forge deploy --environment development` and uploaded the backend/frontend resources to registered ContextGuard app `ec18e41f-f0a3-47ca-82c7-2c149df539f0` in **development**, used by the existing installation on `contextguard-dev.atlassian.net`.

Actual deployment receipt:

- Node **24.22.2**, npm **11.19.1**, local Forge CLI **15.0.0**.
- The approved command reran TypeScript and Vite build successfully. Forge deployment lint reported **No issues found**. Packaging, upload, manifest validation, and environment deployment completed.
- CLI result: **Deployed contextguard to the development environment**, actual app version **2.1.0**, command exit code **0**.
- No unexpected permission, installation, or configuration change was requested. No scopes, install/upgrade, Jira content, staging, or production changes were made.
- At deployment time, stopped after documentation updates with all new functionality live-unverified; no assistant browser/API verification or installation readback was attempted. The user subsequently reported the 2.1.0 observations and limited 2.2.0 single-page happy path below, including positive detection/content, blocker evidence navigation, and refresh success. Raw API field parity, missing-evidence behavior, multi-page retrieval, refresh failure handling, and other evidence controls remain unverified live. Broader risk analysis, confidence scoring, drift, other-source collectors, Rovo, and MCP remain outside the live-verified scope.

Remaining manual verification checklist (not executed by the assistant; subsequent screenshot rendering observations do not verify navigation or raw values):

1. Reload ContextGuard in Atlas Payments (PAY), select **Atlas Payments v4.2**, and confirm PAY-1/PAY-2 still show their correct summaries, Task type, status, and owner.
2. Expand each issue's context details and compare labels/resolution with Jira's actual values. Explicit `[]` should show **No labels**; explicit null resolution should show **Unresolved**. Missing/malformed fields must show unavailable, not known empty values. Optional read-only comparison: `/rest/api/3/issue/PAY-1?fields=labels,resolution` and the corresponding PAY-2 URL on the same site.
3. Open each Jira evidence link, confirm it targets the correct issue, and check collection timestamps, visible count, pages retrieved, and continuation status. With only these two visible results, expect two loaded issues and one page, without a claim to include inaccessible work.
4. Separately click **Refresh issues** and confirm successful reloading of both issues/details, updated collection time, and no error or stale previous-selection data. Report that result before marking live refresh verified. Do not create or modify data for this check.

This is a limited Phase 2 increment, not completion of multi-source context collection. The separately authorized local label blocker check is recorded below; it is not part of deployed 2.1.0. No full risk engine or confidence score has been implemented.

### First Jira evidence-linked blocker rule — development 2.2.0 single-page happy path verified

The user authorized this narrow increment after reporting 2.1.0 UI observations, then explicitly approved the exact development-only deployment. Forge deployed it successfully as **2.2.0** in **development** on 2026-11-04. Subsequent manual reports verify the baseline nonmatch and the positive PAY-1 finding, finding content/evidence rendering, blocker evidence navigation, refresh success, and PAY-2 nonmatching control below. **Initial single-page happy-path validation is complete; this is not comprehensive live validation.**

- Pure, typed evaluator: exact, case-sensitive `release-blocker` plus explicitly null resolution produces one `unresolved-release-blocker` finding per rule/issue. Findings include issue identity, critical severity, explanation, a concrete recommended action, validated canonical Jira issue evidence, and the issue's collection time.
- Known labels without that exact label produce no match; resolution is not needed in that branch. A matching label with known non-null resolution produces no match. Missing/invalid labels, required resolution, identity, collection time, or matching-issue evidence produce **not evaluated**, with a reason. Status names/categories never determine resolution.
- Evaluate only current retrieved visible issues. The last retrieved duplicate ID replaces earlier evidence, so resolved or unavailable later observations remove stale findings. This reuses the existing context's page merge and request lifecycle without new API calls or backend routing.
- Compact findings section preserves the release selector/table/details and shows evaluated/not-evaluated counts, evidence navigation, collection time, severity, explanation, recommended action, skipped reasons, partial-page notices, and the inaccessible-work boundary. With evaluated nonmatches it says **"No matching blockers in evaluated issues"**. With no evaluable evidence it says **"Blocker check not evaluated"** or **"No retrieved issues to evaluate"**. It never claims there are no release risks or displays a readiness verdict/score.
- Local regression cases cover exact labels, resolved/null/unavailable/malformed data, canonical evidence and collection-time validation, status-name non-inference, normalization-to-rule integration, deduplication/latest evidence, UI evidence callbacks, skipped/mixed/empty/partial contexts, refresh replacement/access failure, failed pages, selection changes, and late responses. PAY-style version retrieval, safe transport errors, and existing context behavior remain covered. All Jira and bridge calls are mocks.

Changed files for **this** increment (previous context-details changes were already present):

- New rule/types: `src/shared/risk/openBlockers.ts`, `src/shared/types/risk.ts`.
- Findings UI/integration: new `src/frontend/components/BlockerFindings.tsx`, `src/frontend/App.tsx`, `src/frontend/styles/global.css`.
- Tests: new `tests/risk/openBlockers.test.ts`, `tests/frontend/BlockerFindings.test.tsx`, `tests/fixtures/releaseContext.ts`; extended `tests/frontend/App.test.tsx`.
- Documentation: `IMPLEMENTATION_STATUS.md`, `README.md`, `DECISIONS.md`.

Final local checks on Node **24.22.2**, npm **11.19.1**, Forge CLI **15.0.0**:

| Check                                             | Actual result                                                                                  |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `npm run test`                                    | Pass: **137 tests across 7 files** (40 added for this increment); all Jira/bridge calls mocked |
| `npm run typecheck`                               | Pass; also rerun by the final build                                                            |
| `npm run build`                                   | Pass: TypeScript and Vite, 252 modules transformed                                             |
| `npm run lint`                                    | Pass: ESLint, zero warnings                                                                    |
| `npm run forge:lint -- --environment development` | Pass: **No issues found**; read-only lint, no deployment                                       |
| `npm run format:check` / `git diff --check`       | Pass; final documentation formatting checked separately                                        |

The first sandboxed Forge lint attempt could not access the login Keychain. Rerunning lint with approved access to the existing authentication succeeded (exit 0). No authentication, app-permission, or installation changes were made. An initial existing UI test matched two scope-disclaimer paragraphs; the duplicate wording was removed and the final full test run passed.

Limitations: one label-only rule, no linked-blocker discovery or other risk categories; no global release/project completeness claim; page observations are not an atomic snapshot. Positive PAY-1 detection/content, its blocker evidence navigation, the refresh success path, and PAY-2 nonmatching control are verified only to the extent of the user's single-page manual report. **Raw API field parity, missing-evidence behavior, multi-page retrieval, and refresh failure handling remain explicitly unverified live.** Resolved-blocker, permission/error, and stale-response scenarios also remain fixture-tested only. No broader risk analysis, confidence scoring, decision drift, Confluence, Bitbucket, Teamwork Graph, Rovo, or MCP capability is live-verified. No further Jira edits are authorized.

No scopes, manifest, dependencies, Jira content/labels, installation, subscriptions, or permissions were changed. Only the explicitly approved existing development environment was deployed; no staging or production command was run.

Exact **development-only deployment approved and executed on 2026-11-04**:

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source /Users/ohm/.nvm/nvm.sh
nvm use 24
source .venv/bin/activate
npm run forge:deploy
```

The existing script ran `npm run build && forge deploy --environment development`, targeting registered ContextGuard app `ec18e41f-f0a3-47ca-82c7-2c149df539f0` in development, used by the existing installation on `contextguard-dev.atlassian.net`.

Actual deployment receipt:

- Node **24.22.2**, npm **11.19.1**, local Forge CLI **15.0.0**, with `.venv` activated.
- TypeScript and Vite build passed (252 modules transformed). Deployment lint reported **No issues found**. Packaging, upload, manifest validation, and environment deployment completed.
- CLI result: **Deployed contextguard to the development environment**; actual app version **2.2.0**; command exit code **0**.
- No unexpected permission, installation, or configuration change was requested. No install/upgrade command, dependency changes, Jira writes, automatic label edits, staging deployment, or production deployment occurred.
- At deployment time, no live browser/API check was performed by the assistant. Earlier 137-test local results remain fixture verification; they were not rerun as live tests. The user's later baseline and interaction reports below verify the limited single-page positive/nonmatch happy path, blocker evidence navigation, and refresh success. Resolved blockers, unavailable-evidence cases, multi-page behavior, and refresh failure handling remain fixture-tested only; raw API field parity remains unverified live.
- Stopped after deployment and documentation checks. No test-data changes were made or proposed for automatic execution.

Original **read-only baseline browser checklist** for development 2.2.0 (historical test instructions; later reports below establish the limited observed results):

1. Reload ContextGuard in Atlas Payments (PAY), select **Atlas Payments v4.2**, and confirm PAY-1/PAY-2 retain their expected summaries, Task types, statuses, and owners.
2. Expand both context-details sections. Confirm labels/resolution, issue-specific evidence links, and collection timestamps still render. If both still have known labels without `release-blocker`, expect **2 evaluated · 0 not evaluated · 2 retrieved visible issues** and **No matching blockers in evaluated issues**, with no readiness verdict or score. Record any unavailable fields or error instead of treating them as clear. This expectation does not establish parity with raw Jira values.
3. Inspect visible page/collection coverage and its scope language; optionally open each issue evidence link to confirm PAY-1/PAY-2 navigation. The reported single-page coverage display is verified below. Navigation is subsequently verified specifically for **View blocker evidence for PAY-1**; other evidence controls are not inferred verified.
4. Separately click **Refresh issues**, confirm current collection times and the appropriate blocker-check result, and report any error or stale display. The later report verifies the success path only, with timestamp 04/11/2026, 16:22:57 and exactly one critical PAY-1 finding retained.

The baseline checklist did not authorize labels, resolution changes, or new data. Its nonmatch result alone did not verify positive findings; the user's later positive finding/interaction report supplies the limited live evidence recorded below. It does not authorize further edits.

### Manual 2.2.0 baseline UI verification — user screenshot report, 2026-11-04

The following observations are **live-verified on the user's manual screenshot report**; the assistant did not independently inspect a browser, screenshot, or raw Jira response:

- **Atlas Payments v4.2** loads, with **2 visible issues loaded**, **1 page retrieved**, and coverage text **Jira reports no more visible results**.
- PAY-1 and PAY-2 display **No labels** and **Unresolved**.
- The blocker check displays **2 evaluated, 0 not evaluated**, with **No matching blockers in evaluated issues**.
- No readiness verdict or confidence score is displayed.
- Evidence links and collection timestamps render.

This baseline report verifies the evaluated-nonmatch UI and the reported single-page visible-coverage display. It does not establish inclusion of inaccessible work, raw labels/resolution parity, multi-page correctness, or a general absence of release risks. At this baseline stage, positive findings and interactions were still pending; the subsequent report below verifies the limited positive finding and interaction results.

### Controlled positive test — original PAY-1 label proposal and test steps (historical)

**Historical proposal; no assistant execution.** The user's subsequent manual result below verifies the resulting positive finding happy path. The following proposal is retained as test scope, not a request to repeat an edit. Site: `contextguard-dev.atlassian.net`. Target: **PAY-1 — Implement instant refund validation** only. Proposed change: add the exact case-sensitive label **`release-blocker`** to PAY-1's existing Labels field, preserving every existing label. The final label set is the current label set plus `release-blocker`; if the label is already present, do not duplicate it or perform an unnecessary edit. If Labels is actually empty in Jira, the final set will contain only `release-blocker`.

Change only PAY-1's Labels field. Leave PAY-2, all other editable fields, workflow status, resolution, fix versions, project configuration, and app scopes unchanged. No transitions, resolution updates, API scripts, deployment, or installation changes are proposed. No automatic cleanup/removal is authorized by this proposal.

**Manual Jira UI steps — only after explicit approval:**

1. Open `https://contextguard-dev.atlassian.net/browse/PAY-1`. Confirm its key/summary and inspect its current Labels and Resolution before editing. Do not infer null resolution from a display status such as To Do. If it is already resolved, report that and stop; do not change its resolution for the test.
2. Edit **Labels** inline. Retain every existing label chip, type exactly `release-blocker`, and select/create that label or press Enter. Commit only this field using Jira's inline control; inline edits normally save on clicking away. Do not edit PAY-2. If the field is unavailable or cannot be edited, stop and report the UI limitation before preparing an API alternative or changing configuration.
3. Reopen/read back PAY-1 and verify the label is saved, all prior labels remain, and Resolution is still unresolved. Preserve the actual original labels for any later separately approved removal; do not remove anything now.

UI workflow source: [Atlassian — Update a work item's details](https://support.atlassian.com/jira-software-cloud/docs/update-a-work-items-details/) and [Create and use labels in Jira Cloud](https://support.atlassian.com/jira/kb/how-to-create-and-use-labels-in-jira-cloud/). These describe the generic inline Labels workflow, not an independent check that PAY-1 is currently editable.

**Original planned verification — observed outcomes recorded separately below:**

1. Confirm PAY-1 contains `release-blocker` and is still unresolved.
2. Select Atlas Payments v4.2 in ContextGuard and click **Refresh issues**.
3. Confirm exactly **one critical blocker finding**, for **PAY-1**, without duplication or a readiness verdict/score.
4. Confirm the PAY-1 finding's issue evidence link, collection time, explanation, and concrete recommended action render. Link rendering does not mark link navigation verified.
5. Confirm PAY-2 remains an **evaluated nonmatch**, with no finding for PAY-2; with the same two visible issues and valid fields, expect **2 evaluated, 0 not evaluated** overall. Check that PAY-2's labels are unchanged. The user's subsequent report confirms PAY-2 as a live-observed nonmatching control and verifies refresh success; it does not establish raw API field parity.

The assistant has made no Jira content or label changes. Do not repeat the label addition or perform cleanup under this documentation-only update.

### Manual 2.2.0 positive blocker and interaction verification — 2026-11-04

Evidence source: the user's manual verification report for the existing development installation on `contextguard-dev.atlassian.net`, Atlas Payments v4.2. No independent assistant browser, raw API, or resolver-trace verification was performed.

| Check                                       | Actual reported result and verification status                                                                                                                          |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Positive blocker detection                  | **Live-verified:** exactly one critical finding for PAY-1, retained after refresh                                                                                       |
| Finding content and evidence-link rendering | **Live-verified:** the PAY-1 finding's evidence, collection time, explanation, and recommended action render                                                            |
| Blocker evidence-link navigation            | **Manually verified:** clicking **View blocker evidence for PAY-1** opened the correct Jira issue; this does not verify every other evidence control                    |
| Refresh issues success path                 | **Manually verified:** clicking **Refresh issues** updated the collection timestamp to **04/11/2026, 16:22:57**, while retaining exactly one critical finding for PAY-1 |
| PAY-2 nonmatching control                   | **Live-observed:** PAY-2 remains the nonmatching control; no PAY-2 finding is reported                                                                                  |

**The initial single-page blocker-rule happy-path validation is complete. This is not comprehensive live validation.** The displayed timestamp is preserved exactly as reported, without inferring an API timestamp or timezone. These observations do not establish raw API field parity or the correctness of untested branches, all inaccessible work, or a release-readiness verdict.

Explicitly **unverified live**: **raw API field parity; missing-evidence behavior; multi-page retrieval; refresh failure handling**. Resolved-blocker, permission/access-loss, and stale-response scenarios also remain unverified live despite local fixture coverage. Other risk rules/scoring, decision drift, Confluence, Bitbucket, Teamwork Graph, Rovo, and MCP remain outside the live-verified scope.

This update changes documentation only. No code, deployment, scopes, installation, dependencies, or Jira data were changed by the assistant; no further label edits or cleanup were performed.

## Phase 2 — Context collection (partial; Jira evidence and selected Confluence slice)

The existing `jira.collector.ts` is a working release collector. The 2026-11-07 local increment adds bounded rich Jira evidence, shared `ReleaseContext` contracts, pure assembly and a grouped Jira context view. Other-source collectors, backend source orchestration and persistence remain incomplete. A description hyperlink records only that the link appears in collected Jira description content; it does not establish target content, a decision/requirement classification, approval or a dependency.

- [x] Implement and locally test Jira fix-version/epic discovery, selected-release retrieval, invoking-user access checks, pagination and safe errors; fix-version happy path live-verified, other branches as recorded above.
- [x] Implement and locally check the approved description-reference slice under existing `read:jira-work`: literal source-description hyperlinks, typed evidence/coverage, compact details/selection, and reliability regressions. Development **2.3.0** deployed; limited no-reference and one-reference rendering happy paths observed. Navigation/selection, other evidence states and broader reliability remain live-unverified.
- [x] Implement and locally verify the authorized Jira-only labels/resolution/evidence/coverage increment (97 tests); deployed to development as 2.1.0 after explicit approval.
- [x] Live-verify the reported 2.1.0 UI observations: PAY summaries, expanded details, No labels, Unresolved, issue-specific evidence links, collection timestamps, status, and owner rendering.
- [x] Live-verify reported 2.2.0 baseline UI: version loads, two visible issues, one page, no more visible results, No labels/Unresolved, evidence links/timestamps rendering, two evaluated/nonmatching issues, and no verdict/score.
- [x] Manually verify the 2.2.0 Refresh issues success path and **View blocker evidence for PAY-1** navigation, based on the user's interaction report.
- [ ] Live-verify raw API field parity, missing-evidence behavior, multi-page retrieval, and refresh failure handling; these remain explicitly unverified live. Other evidence controls are not covered by the PAY-1 blocker-link report.
- [x] Implement and locally test bounded Jira collection/normalization for reporter/observed participants, explicit issue links and direction, parent/subtasks, returned comment preview/update time, explicit description criteria section and per-issue fix versions. Preserve missing/malformed/partial states and source evidence/time. No dependency/blocker classification or linked-target fetch is added. Full comment history, custom-field criteria mapping and broader relationship traversal are not claimed.
- [x] Implement and focused-test on-demand collection of one explicitly selected supported same-site Confluence reference, bounded text/labels/version history, source evidence/time and availability/coverage; no decision/requirement classification or approval inference. Live-observed on `3.1.0` and `4.5.0` for `PAY-1 → 229702`.
- [x] Implement bounded release-wide Confluence page aggregation (`getReleaseConfluencePages`, `RELEASE_CONFLUENCE_PAGE_CAP = 5`, `toConfluenceSourceResult`) into `ReleaseContext.sources.confluence` and `ContextMap` using existing `read:page:confluence`; deployed in `4.6.0` and live-verified on `4.8.0` for `PAY-1 → 229702`, `5`-page cap truncation (`7` referenced, `2` `limit-reached`), and `not-found-or-inaccessible` (`999999999`). `403 denied`/malformed metadata and decision/requirement classification (`unverified`) remain mocked-only or open.
- [ ] Implement Bitbucket collection and issue/PR association evidence, including PR state, author, reviewers, approvals and available branch metadata.
- [ ] Implement Teamwork Graph collection and permission-aware relationship evidence; no connector or access validation exists yet.
- [x] Define shared context/issue/decision/claim/PR/dependency/person/team/evidence/finding contracts and a pure normalized `ReleaseContext` assembler with fixture tests. This does not implement the other collectors, classification, Phase 4 extraction or additional risk rules.
- [x] Implement per-source available/partial/unavailable/denied/error modeling, collection times and UI distinctions; Jira and the separate selected-page resolver are implemented locally. The grouped view does not aggregate selected Confluence page evidence; other collectors remain unavailable.
- [ ] Connect backend multi-source orchestration to approved real collectors; test source degradation, access checks, refresh replacement and per-source coverage through the resolver path.
- [ ] Design, implement and test permission-aware Forge Storage snapshots, including access boundaries and refresh/invalidation behavior. Implemented, locally tested and deployed to development (4.0.0–4.4.0): save, list, view, delete, comparison with current data, snapshot-to-snapshot comparison, the storage-expiry check and visibility-search pagination, with live checks recorded in [RELEASE_SNAPSHOTS.md](docs/RELEASE_SNAPSHOTS.md). Still unverified live: access to a genuinely restricted issue, and a removal listed (rather than suppressed) when the later side is complete; other recorded gaps remain.
- [x] Implement and locally test a grouped context map with Jira issue/link/people evidence, source states/times and known-empty versus unavailable/denied handling. Other-source rendering is fixture-tested, not connected or live-verified.
- [ ] Complete real-source context-map integration for pages/decisions/PRs/dependencies/teams after the corresponding collectors and access are implemented.
- [x] Add Jira normalization/criteria/coverage, shared assembly, map and refresh UI tests, plus selected Confluence collector/resolver/transport/UI/request-generation tests. Exact results and intermittent default-check failures are retained in the latest receipt; do not infer a consistently green suite from focused passes.
- [ ] Add remaining collector/backend-orchestration/storage integration tests and live acceptance. Keep longer cursor-cycle/changing-page gaps and current live evidence gaps explicit.

**Access and sequencing:** only the Jira read path is currently installed/permissioned. The bounded local selected Confluence slice is implemented under explicit approval; broader work remains separate. Cloud APIs/access steps are proposed in [PHASE2_ACCESS_PROPOSAL.md](docs/PHASE2_ACCESS_PROPOSAL.md), not executed. Obtain approval before cloud scope/compatibility/installation/connection/consent changes. The linked-blocker rule remains Phase 3. No new scope, deployment, installation or Jira/Confluence edit was performed in this slice.

## Phase 3 — Risk engine (Jira blocker, linked-blocker, acceptance-criteria, and `staleRequirements` rules + scoring deployed as 4.8.0)

`openBlockers.ts` evaluates both exact `release-blocker` labels and explicit Jira `blocks` / `is blocked by` links over collected release issues, `missingAcceptanceCriteria.ts` evaluates `jiraContext.acceptanceCriteria`, `staleRequirements.ts` evaluates collected Confluence page freshness, and `engine.ts` + `scoring.ts` compute a clamped `0–100` confidence score with itemised deductions and explicit partial/unavailable/not-evaluated disclosures. Deployed as development `4.8.0` and live-verified on `PAY` (`Atlas Payments v4.2` and isolated `Edge Verification v0.1` edge pass) for label blockers, deduplicated in-release/resolved/outside-release linked blockers, missing/short/placeholder/adequate/partial AC branches, non-stale (`229702`), stale post-`Done` (`3571714`), `5`-page cap truncation, `not-found` Confluence error (`999999999`), confidence deductions (`65 / 100`, `70 / 100`), and `ConfidenceHeader` partial/not-evaluated disclosures; `> 90`-day age branch, `403 denied` Confluence pages, clamping, empty-deduction UI state, and Bitbucket/Teamwork Graph rules remain mocked-only or pending.

- [x] Implement and locally test the first exact-label/null-resolution blocker rule, evidence-linked findings, and compact UI; deployed development 2.2.0. Baseline and positive PAY-1 happy-path observations live-verified; no score or readiness verdict.
- [x] Complete initial single-page positive blocker happy-path validation: one critical PAY-1 finding, finding content/evidence rendering, manually verified blocker navigation and refresh success, and live-observed PAY-2 nonmatching control. Based on user reports, not comprehensive live validation.
- [x] Complete the blocker rule's **linked-blocker** branch locally using explicit Jira link type/direction and available status/resolution evidence (`evaluateOpenBlockersDetailed` / `evaluateOpenBlockers`); missing/external/unavailable linked evidence stays `not-evaluated`. Deployed in `4.5.0`–`4.8.0` and live-verified on `4.8.0` (`PAY-113`/`PAY-114` reciprocal deduplication, `PAY-113` resolved nonmatch, `PAY-117` outside-release `not-evaluated`); missing/unavailable field edges remain mocked-only.
- [x] Implement and test the **missing/short acceptance criteria** rule (`missingAcceptanceCriteria.ts`) over `jiraContext.acceptanceCriteria` (explicit `"Acceptance criteria"` heading, `< 20`-char/placeholder threshold), keeping unavailable descriptions `not-evaluated`. Deployed in `4.5.0`–`4.8.0` and live-verified (`PAY-1`/`PAY-2` missing headings, `PAY-113` adequate nonmatch, `PAY-114` `< 20`-char short AC, `PAY-115` `TBD` placeholder, `PAY-116` partial-description `not-evaluated`); missing/malformed description branches remain mocked-only.
- [ ] Implement the **unreviewed PR** rule using collected state/reviewers/approvals and explicit issue association evidence.
- [ ] Implement the **dependency not ready** rule using collected dependency relationships and explicit completion semantics.
- [x] Implement the Phase 3 **stale requirements** rule (`src/shared/risk/staleRequirements.ts`) using collected Confluence page version/`modifiedAt` evidence (`> 90` days or modified after a referencing `Done` issue's `updatedAt`, `medium`, `−5` pts), keeping cap-limited/denied/failed/unavailable pages `not-evaluated`. Deployed in `4.6.0`–`4.8.0` and live-verified for non-stale (`229702`), post-`Done` stale (`3571714`, `−5 pts`), `5`-page cap `not-evaluated` (`229689`, `229477`), and `not-found` failure (`999999999`); `> 90`-day age branch, `403 denied`, and missing-metadata branches remain mocked-only. Decision drift remains Phase 4 under the implementation prompt.
- [x] Define a general `RiskFinding` contract during the Phase 2 shared-model increment; TypeScript passes.
- [x] Implement multi-rule orchestration (`src/shared/risk/engine.ts`) using `RiskFinding`, retaining evidence, affected objects, severity, explanation, concrete action, detection/collection times, deterministic IDs/deduplication and not-evaluated states. Deployed in `4.5.0`–`4.8.0` and live-verified on `PAY`.
- [x] Define and implement transparent deductions and a score clamped to 0–100 (`src/shared/risk/scoring.ts`), plus `ConfidenceHeader` and `RiskCard` UI integration with separated unavailable/not-evaluated disclosures. Deployed in `4.5.0`–`4.8.0` and live-verified (`65 / 100`, `70 / 100`, itemised deductions, source/item-aware partial & complete-evidence wording, and Confluence cap/failure disclosures); `"No deductions from evaluated risk rules."`, not-evaluated-only partial banner, and `0–100` clamping remain mocked-only.
- [x] Test linked-blocker, acceptance criteria, multi-rule orchestration, scoring/clamping, and UI components locally with Vitest; live acceptance of unexercised branches and remaining non-Jira rules remain pending.

**Dependencies and acceptance:** PR checks need Bitbucket evidence; requirement staleness needs release-wide Confluence page content/version/review context; dependency checks need explicit Teamwork Graph / cross-source relationships and completion semantics. Full Phase 2/3 acceptance remains open until remaining rules are implemented and verified live.

## Phase 4 — Decision-drift engine

- [ ] Extract LLM claims through a strict validated schema and preserve source metadata.
- [ ] Compare versions for added, removed, changed, and contradictory claims.
- [ ] Match implementation through deterministic links, semantic candidates, and LLM verification.
- [ ] Filter low-confidence matches and display previous/current decisions with affected work and evidence.
- [ ] Test extraction validation, comparison, classification, and match filtering.

## Phase 5 — Rovo agent

- [ ] Add the ContextGuard prompt and agent manifest module.
- [ ] Implement context, risk-report, and drift read actions.
- [ ] Implement explicitly requested checklist and release-brief writes with permissions and auditing.
- [ ] Verify evidence-linked answers and explicit write intent on the development site.

## Phase 6 — MCP tools

- [ ] Confirm current `rovo:mcp` availability and syntax.
- [ ] Expose three read-only context, risk-report, and drift tools with shared implementations.
- [ ] Verify structured output, evidence, missing data, and safe permission errors in a compatible agent.

## Phase 7 — Frontend polish

- [ ] Complete confidence header, risk cards, drift panel, context map, and action bar.
- [ ] Complete loading, empty, error, denied, stale, refreshing, and action-result states.
- [ ] Add refresh and supported Rovo chat entry point; verify accessibility and readable evidence.

## Phase 8 — Testing, quality, and submission readiness

- [ ] Cover risk, scoring, drift, evidence, permissions, and resolver failures.
- [ ] Add clean, blocker, drift, dependency, no-PR, incomplete-criteria, missing-owner, and incident fixtures.
- [ ] Add validated input, safe typed errors/logging, appropriate retries, and source degradation.
- [ ] Pass tests, TypeScript, Forge lint, deployed QA, and secret checks.
- [ ] Complete Atlas Payments v4.2 demo data and README, DECISIONS, and SUBMISSION documentation.
- [ ] Prepare installation instructions, screenshots, public demo video, and judge evaluation notes.

## Environment and dependencies

- The existing `.venv` is used for Python work; no Python dependencies are currently required.
- The specified application is Node.js/TypeScript. Its npm dependencies will be installed locally in this directory with `.venv` activated.
- ContextGuard has its own local Git repository on `main`; unrelated work in the parent projects repository remains untouched.
- The user-selected site is `contextguard-dev.atlassian.net`; Forge login, registration, earlier lint, development deployment, and approved development installation are complete. The user manually verified ContextGuard navigation, page/empty-state rendering, fix-version discovery/selection, live selected-version issue retrieval, basic issue fields, and the limited 2.2.0 single-page blocker-rule happy path in PAY. Refresh success and PAY-1 blocker evidence navigation are manually verified. Raw API field parity, missing-evidence behavior, multi-page retrieval, and refresh failure handling remain explicitly unverified live; backend traces have not been independently inspected by the assistant. Installed development 2.3.0 retains only `read:jira-work`; the approved local Confluence manifest declaration has not been deployed. Latest validation limitations are recorded at the top of this file.
