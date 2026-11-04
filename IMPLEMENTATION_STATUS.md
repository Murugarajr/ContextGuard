# ContextGuard implementation status

Updated: 2026-11-04. Specifications: `docs/implementation_plan.md` and `docs/codex_implementation_prompt.md`.

Work proceeds in phase order. A phase is complete only after its acceptance criteria have been verified; local checks do not substitute for a deployed-site check.

## Resume verification — 2026-11-04

- Confirmed commit `e933b40` (`feat: first commit`) includes the explicit `contextguard-dev.atlassian.net` installation target in the package script and documentation. The working tree was clean at the start of this verification.
- Reran `npm run check` using Node.js 24.22.2 and Forge CLI 15.0.0: ESLint, formatting, 43 tests, TypeScript, and the frontend build pass.
- Aligned the Node engine requirement in `package.json` and `package-lock.json` with Forge CLI 15's minimum patches for the project's supported Node 22/24 lines.
- The user subsequently registered `contextguard` in the **ContextGuard Development** Developer Space and accepted the displayed terms. `manifest.yml` now contains app ID `ec18e41f-f0a3-47ca-82c7-2c149df539f0`.
- Forge lint passes with no issues. The first deployment attempt failed during packaging because the root TypeScript config disabled emission; this was fixed, all 43 tests and local checks were rerun successfully, and development deployment then succeeded as Forge app version **2.0.0**.
- With explicit user approval, installed the deployed development build on `contextguard-dev.atlassian.net` with only `read:jira-work`. Forge installation readback confirms it is up to date. Automated browser checks were blocked at installation time. The user subsequently verified project navigation, ContextGuard rendering, the empty state, fix-version discovery/selection, live issue retrieval, and basic issue-field rendering manually in Atlas Payments (PAY). Refresh issues behavior remains unverified on the site.

## Phase 1 — Forge foundation (fix-version read path live-verified by user; remaining QA pending)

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
- [x] Deploy to the Forge development environment (app version 2.0.0).
- [x] Install on `contextguard-dev.atlassian.net` in the Forge development environment with only `read:jira-work`, after explicit user approval.
- [x] Verify project navigation in Atlas Payments (PAY), based on the user's manual browser report.
- [x] Verify ContextGuard page rendering with the Dev badge, based on the user's manual browser report.
- [x] Verify the "No releases found" empty-state rendering, based on the user's manual browser report.
- [x] Complete the approved minimal test-data creation: version `10000` and Tasks PAY-1/PAY-2, with saved-field verification based on the user's manual browser results.
- [x] Verify Jira project-page rendering, based on the user's manual end-to-end browser report.
- [x] Verify fix-version discovery and selection: Atlas Payments v4.2, Unreleased.
- [x] Verify live issue retrieval for that version: "2 visible issues loaded", PAY-1 and PAY-2.
- [x] Verify basic issue-field rendering: the approved summaries, Task types, To Do statuses, and an owner displayed for each issue (owner identities not supplied).
- [ ] Verify Refresh issues behavior on the actual site. The button is visible; clicking it and checking a refreshed result were not reported.
- [ ] Independently inspect resolver request/response traces if needed; the live result above is based on the user's app observation, not assistant browser/API access.
- [ ] Complete the remaining actual-site permission, pagination, error, and frontend secret-boundary checks.

### Files created or changed

- Forge/build/tooling: `manifest.yml`, `package.json`, `package-lock.json`, `tsconfig.json`, Vite/Vitest/ESLint/Prettier configuration, `.gitignore`, `.env.example`.
- Backend: `src/index.ts`, Jira client/collector/transport types, context resolver, access checks, input validation, and safe typed errors.
- Frontend: React entry point, `App.tsx`, release selector, empty/error states, request-state hook, and responsive CSS using Atlassian reset/tokens.
- Tests: Jira fixtures, resolver/access/pagination cases, invoking-user transport cases, bridge envelope handling, and UI behavior.
- Documentation: `README.md`, `DECISIONS.md`, `SUBMISSION.md`, this checklist, and `docs/DEVELOPMENT_SITE.md`.
- The two original specification documents were not modified.

### Verification and how to test

From the project directory with `source .venv/bin/activate`:

| Check                                                                                 | Result                                                                                                                              |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `npm run check`                                                                       | Pass: ESLint with zero warnings, Prettier, 43 tests, TypeScript, and frontend build                                                 |
| Latest local test run                                                                 | 56 passing tests across 4 files on Vitest 5.1.0; includes explicit error-versus-empty regression coverage                           |
| Installed `@forge/manifest` local validator                                           | Pass: `success: true`, no errors                                                                                                    |
| Root package/lockfile metadata comparison                                             | Pass                                                                                                                                |
| Frontend asset scan for Forge credential variable names and backend `api.asUser` code | No matches                                                                                                                          |
| `npm run forge:lint -- --environment development`                                     | Pass: no issues found                                                                                                               |
| App registration                                                                      | Complete: real ID in manifest; ContextGuard Development Developer Space                                                             |
| `npm run forge:deploy`                                                                | Pass: deployed to development as Forge app version 2.0.0                                                                            |
| `npm run forge:install`                                                               | Pass: installed in Jira on `contextguard-dev.atlassian.net`, development environment                                                |
| `npm exec forge -- install list --json`                                               | Pass: development, major version 2 (Latest), status Up-to-date                                                                      |
| Project navigation / ContextGuard page / empty-state rendering                        | Verified by the user's manual browser report in Atlas Payments (PAY), with the Dev badge visible                                    |
| Minimal test-data creation / saved-field verification                                 | Complete by user's manual browser report: version `10000`, PAY-1, and PAY-2; both Task GETs returned HTTP 200 and all checks passed |
| Jira project-page rendering / fix-version discovery and selection                     | Verified by the user's manual end-to-end app report: Atlas Payments v4.2, Unreleased                                                |
| Live selected-version issue retrieval / basic issue-field rendering                   | Verified by the user's manual end-to-end app report: 2 issues; PAY-1/PAY-2; correct summaries, Task, To Do, owners displayed        |
| Refresh issues                                                                        | Button visible; live refresh behavior unverified. Local refresh/access-loss behavior has fixture test coverage                      |
| Backend request evidence                                                              | Successful live app read path reported by user; raw resolver traces/statuses not independently inspected by assistant               |

Behavior checks cover cross-project rejection, missing Browse Projects permission, malformed/JQL-injection IDs, cursor pagination and incomplete pages, user-context calls, safe errors, empty results, navigation, refresh after access loss, and late responses after switching releases. These are fixture tests, not deployed integration tests.

### Installation verification — 2026-11-04 (historical installation-time results)

- Installed the currently deployed Forge development build (version **2.0.0**) in Jira on **contextguard-dev.atlassian.net**. The consent prompt requested only `read:jira-work`, matching the user's explicit approval. No additional scopes were requested or granted.
- The CLI reported `Install in Jira complete!`. Installation ID: `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3`. Independent `forge install list --json` readback returned one installation: environment `development`, product `Jira`, major version `2 (Latest)`, app version `2`, status `Up-to-date`. No staging or production Forge installation was performed.
- The CLI displayed a warning that the target was a production site. The exact site was user-approved, and the command and subsequent readback confirmed the Forge environment was **development**. The warning did not change the requested scope or Forge environment.
- Browser verification is **blocked**. The browser inventory was empty, and the in-app browser was unavailable. When offered an alternate local browser, the user selected **Stop after installation and report verification blocked**. No further browser verification was attempted.
- Jira page loading, fix-version/epic release selection, live issue retrieval, and runtime user permissions remain **unverified**. Installation reported no configuration or permission errors; runtime configuration and permission errors cannot be assessed without invoking the installed page.
- A read-only `forge logs --environment development --since 30m --limit 20` query returned no entries. This does not establish runtime success or the absence of permission errors.
- No Jira content was created, modified, or deleted during verification. No test versions, epics, issues, comments, or projects were seeded.
- Phase 1 remains incomplete pending live Jira acceptance. Phase 2 has not started.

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
- **Refresh issues behavior remains unverified live:** the button is visible, but no click/refreshed-result test was reported. Epic selection, live pagination, permission-denied/error scenarios, and any additional deployment QA remain unverified unless separately recorded. Local fixture coverage does not substitute for those live checks.
- **Verification boundary:** risk analysis, confidence scoring, decision drift, Confluence, Bitbucket, Teamwork Graph, Rovo, and MCP are not live-verified. Their implementation status is listed below; the Jira issue table does not compute release readiness.
- Changed-test ESLint, TypeScript, repository formatting, and `git diff --check` pass. Runtime source was not changed; no redeployment was needed for the local test/documentation additions.
- No Jira data was created or changed by the assistant, no app deployment or reinstall was performed, and the manifest still requests only `read:jira-work`.

### Known gaps and next step

- The development installation and the user's manual end-to-end fix-version read verification are complete on `contextguard-dev.atlassian.net`. The existing version `10000` and Tasks PAY-1/PAY-2 suffice for the next Jira-only read increment; no further demo data is authorized. The assistant still has no connected browser or independently inspected live request traces.
- Remaining Phase 1 QA includes testing Refresh issues behavior live and the additional access/error/pagination checks. The core fix-version render/select/retrieve path is live-verified by the user's report. This review does not mark all QA or later phases complete; no Phase 2 implementation changes were made.
- The user upgraded the project to Forge CLI 15.0.0. Node.js 24.22.2 is available via nvm; use that runtime rather than the older system Node.
- Optional Forge CLI usage analytics was disabled locally for unattended checks. The user confirmed successful login and accepted the Developer Space terms; authenticated Forge lint and the development deployment now pass.
- The 2026-11-03 audit snapshot, before the user's CLI 15 update, reported 53 dependency findings: 3 low, 28 moderate, 19 high, 3 critical. The runtime-only audit reported 9 findings (4 moderate, 5 high, 0 critical). Counts need refreshing for the updated toolchain. Atlassian SDK/tool dependencies retained upstream advisories; audit-proposed breaking downgrades/overrides were not applied blindly. Dependency security remains a gap before production/MVP sign-off. Reproduce with `npm audit` and `npm audit --omit=dev`.

### Context-collection and risk inventory — 2026-11-04

Reviewed `docs/implementation_plan.md`, all current source files, the four test files, and the phase guidance in `docs/codex_implementation_prompt.md`. The last recorded test run has 56 passing tests; this documentation-only review does not claim a fresh test execution.

| Component                                                                              | Implementation and local verification                                                                                                                                                             | Live verification                                                                                                    |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Jira release discovery                                                                 | `jira.client.ts` / `jira.collector.ts`: non-archived versions, hierarchy-level-1 epics, pagination; resolver and transport fixture tests                                                          | Fix-version path verified by user; epic path not live-verified                                                       |
| Jira release issue reads                                                               | Project-scoped fix-version search or epic root/immediate children; version/epic membership validation; basic issue mapping; tests for scope, access, malformed input, pagination, and safe errors | Selected fix version and PAY-1/PAY-2 verified by user                                                                |
| Shared context types                                                                   | Phase 1 `ReleaseSelection`, `ReleaseOption`, `ReleaseIssue`, and page/error types exist; exercised by collector/resolver/UI tests                                                                 | Basic fields rendered in the user's app report                                                                       |
| Frontend context handling                                                              | Release selection, issue table/links, loading/empty/error states, refresh hook, pagination/deduplication, late-response suppression; fixture tests                                                | Discovery/selection/table verified; refresh behavior, pagination, and issue-link clicks not confirmed by this report |
| Full Jira context enrichment                                                           | Not implemented: labels, reporter/owner identity model, explicit fix-version fields per issue, descriptions/acceptance criteria, comments, issue links, blockers/dependencies                     | Not verified                                                                                                         |
| Normalized multi-source `ReleaseContext`, `Person`, `EvidenceLink` and source coverage | Not implemented; issue URLs and `collectedAt` exist but are not the planned shared evidence/context model                                                                                         | Not verified                                                                                                         |
| Snapshots / storage / grouped context map                                              | Not implemented; no persistence or source freshness/degradation framework. Only per-response collection time exists                                                                               | Not verified                                                                                                         |
| Confluence / Bitbucket / Teamwork Graph collectors                                     | No collector source or tests exist                                                                                                                                                                | Not verified                                                                                                         |
| Risk rules / engine / scoring                                                          | No risk source or tests exist; no blocker, acceptance-criteria, PR-review, dependency, stale-requirement, drift, or confidence calculation                                                        | Not verified                                                                                                         |
| Drift / Rovo / MCP                                                                     | No implementation or tests exist in current source/manifest                                                                                                                                       | Not verified                                                                                                         |

### Proposed next smallest Jira-only increment (not implemented)

First, separately test the existing Refresh issues button manually using PAY-1/PAY-2; this requires no code, scopes, data, or installation changes. Keep its live behavior unverified until a result is reported.

For the next development increment, extend the existing selected-version read path into a typed Jira context response: request `labels` and `resolution` alongside the current fields, preserve the existing permission checks and pagination, and normalize their values with source/collection metadata and issue evidence links. Render those facts for PAY-1/PAY-2 in a small context-details view. Distinguish an explicit empty label list or null resolution from a missing/unavailable field. Mark other sources as not integrated, rather than silently representing them as successfully empty.

Acceptance: locally test field selection, normalization of present/empty/missing values, partial-page coverage, permission/upstream errors, and frontend rendering; then verify the enriched response for the same two live issues in a separately approved development deployment. The existing enhanced JQL search supports an explicit fields list and the current `read:jira-work` scope; no new API scope, storage, package, demo data, or reinstall is proposed. Deployment/installation changes require explanation and explicit approval before execution.

This is a limited Phase 2 increment, not completion of multi-source context collection. A later Phase 3 increment can consume that context for an evidence-linked `release-blocker` label check; linked blockers need additional issue-link context, and a full confidence score must not imply that unimplemented checks ran. No risk engine is being implemented as part of this review.

## Phase 2 — Context collection

- [ ] Implement Jira, Confluence, Bitbucket, and Teamwork Graph collectors with graceful source degradation.
- [ ] Define shared context, issue, decision, claim, PR, dependency, person, team, evidence, and finding types.
- [ ] Normalise and persist permission-aware snapshots in Forge Storage.
- [ ] Show a grouped context map, unavailable sources, freshness, and refresh time.

## Phase 3 — Risk engine

- [ ] Implement pure blocker, acceptance-criteria, PR-review, dependency, and stale-requirement rules.
- [ ] Attach evidence, affected objects, actions, severity, and deductions to every finding.
- [ ] Calculate a clamped, transparent confidence score and display itemised deductions.
- [ ] Test every rule and scoring.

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
- The user-selected site is `contextguard-dev.atlassian.net`; Forge login, registration, lint, development deployment, and approved development installation are complete. The user manually verified ContextGuard navigation, page/empty-state rendering, fix-version discovery/selection, live selected-version issue retrieval, and basic issue fields in PAY. Refresh issues behavior remains unverified live; backend traces have not been independently inspected by the assistant. The manifest remains unchanged with only `read:jira-work`.
