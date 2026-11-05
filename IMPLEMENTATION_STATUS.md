# ContextGuard implementation status

Updated: 2026-11-04. Specifications: `docs/implementation_plan.md` and `docs/codex_implementation_prompt.md`.

Work proceeds in phase order. A phase is complete only after its acceptance criteria have been verified; local checks do not substitute for a deployed-site check.

## Local description-reference increment — 2026-11-04

**Implemented, locally checked, and deployed after explicit approval as development 2.3.0. All new reference functionality remains live-unverified.** The user's manual 2.2.0 Refresh issues success and PAY-1 blocker evidence-link navigation confirmations below are preserved; deployment does not broaden them or establish comprehensive validation.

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

**Remaining live gaps:** raw API field parity, missing required evidence, multi-page retrieval, refresh failure/stale-evidence handling, and **all new description/reference behavior and navigation**. No suitable reference in PAY is assumed or created. Prior 2.2.0 evidence remains only the initial single-page blocker happy path, including manually confirmed refresh success and PAY-1 blocker evidence navigation; target page access/content/classification is not verified. No broader rules, confidence score, decision drift, Confluence collector, Bitbucket, Teamwork Graph, Rovo, or MCP is live-verified.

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
- **All new reference rendering, evidence states, selection, source/target navigation, and expanded reliability behavior remain live-unverified until actual observations are reported.** Prior 2.2.0 observations remain version-specific historical evidence. Raw API parity, missing evidence, multi-page retrieval, refresh failure/stale handling, longer cursor-cycle and changing-page gaps remain open as described above.
- Status/README/coverage-report deployment summaries updated; documentation formatting and `git diff --check` passed. The manifest and package files have no changes from Git HEAD. The landing support draft remains unsubmitted. Stopped before any test-data changes.

### Read-only browser checklist for development 2.3.0 — not yet performed

1. Open ContextGuard using the working PAY project navigation/direct URL and confirm the Dev badge. Select **Atlas Payments v4.2**. Check PAY-1/PAY-2 summaries, status/owner and issue counts. With unchanged evidence, expect exactly one critical unresolved blocker for **PAY-1** and **PAY-2** as an evaluated nonmatch; no readiness verdict or score.
2. Click **View blocker evidence for PAY-1** and confirm the correct Jira issue; separately check PAY-2's Jira evidence navigation. Record exactly which controls were tested. Prior 2.2.0 navigation does not establish a 2.3.0 result.
3. Return to ContextGuard and click **Refresh issues**. Confirm loading/replacement, a successful collection time and the expected finding/control. Record any error rather than calling it a successful refresh. Collection time is retrieval time, not proof of Jira index freshness.
4. Expand each issue's existing context details and inspect **Description references**. Record the actual state: successful zero-supported-reference collection, missing description, malformed evidence, partial extraction, unsupported-link exclusions, or unavailable site context. Do not manufacture missing/partial cases or change permissions/data; only observed states become live-verified. Unsupported links alone must not imply collection failure.
5. If an existing supported reference is present, check source issue, target URL/page ID, **references**, **This hyperlink appears in the collected issue description**, and collection time. If several exist, confirm total count and selection of each. Inspect extraction limits/partial coverage and retain visible-issue pagination scope. Check the explicit **Target content was not collected; target classification is unverified. Page access is not verified** disclaimer. Rendering does not verify target existence, classification, content, access, or navigation.

### Suitable existing reference and conditional manual test-data proposal

**Read-only inspection result — user's subsequent report:** PAY-1: **none**; PAY-2: **none**. Neither description contains a matching Confluence hyperlink or URL inline card. The user confirmed that no descriptions were edited and no links were added. This establishes the reported existing-data baseline only; it does not verify ContextGuard's description collection, extraction, or no-reference rendering. No raw field parity, explicit null/empty/missing distinction, or target page is inferred from this report.

**No-reference app baseline: pending.** Development **2.3.0** deployment is already complete; no repeat deployment was run in response to this report. Browser inventory again returned no connected apps/browsers, so the assistant cannot independently inspect the installed app. Before any test-data change, the user is asked to select Atlas Payments v4.2, click Refresh issues, expand PAY-1/PAY-2 details, and report each Description references message/count and the finding/control result. For successfully collected descriptions without supported links, the expected display is **0 supported references in inspected description content** and **No supported Confluence references in this collected description**. Missing/malformed/site-context/error states must be reported as such, not recorded as a successful known-empty baseline. Expect the unchanged-data blocker/control result only if their required evidence is collected successfully: one critical PAY-1 finding, PAY-2 evaluated/nonmatching. No branch becomes live-verified until the actual app observation is supplied.

Browser-readable description endpoints, not executed by the assistant: `https://contextguard-dev.atlassian.net/rest/api/3/issue/PAY-1?fields=description` and the same path with `PAY-2`. Use the existing signed-in browser; do not use the saved API token. Inspect existing descriptions or app-rendered references without modifying them. No Confluence API request is proposed.

**Positive-test proposal preparation — awaiting a confirmed real URL and the app baseline:** neither issue currently provides a suitable reference on the user's report. The smallest proposed change remains **PAY-1's Description only**: append a single paragraph containing **Context reference**, linked through Jira's hyperlink control to **one real existing same-site Confluence page URL supplied/confirmed by the user**. Retain every existing description paragraph and all other fields, especially the exact **release-blocker** label, resolution, fix version, assignee and priority; leave **PAY-2 unchanged as the no-reference control**. Do not create a page or classify its content. Repository URLs used by extraction tests are fixtures, not confirmed existing pages, and are not candidate live test targets.

The exact URL is not known. A pending question requests the copied full URL of a confirmed existing page. Do not invent a URL/page ID, substitute a fixture, ask approval for a placeholder, or fetch Confluence content to fill this gap. Once the URL and no-reference app baseline are reported, present the exact appended paragraph/hyperlink for separate approval; do not replace or assume the existing description is empty. No edit, cleanup, or test-data change has been executed or authorized by deployment approval or the read-only inspection report.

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

## Phase 1 — Forge foundation (fix-version read path live-verified by user; remaining QA pending)

### Separate live Refresh issues check — success path manually verified

Status: **success path manually verified** on development **2.2.0**, based on the user's report. Clicking **Refresh issues** updated the displayed collection timestamp to **04/11/2026, 16:22:57** while retaining exactly one critical finding for PAY-1. The timestamp is recorded as displayed; no timezone or raw API timestamp is inferred. Refresh failure handling, access-loss handling, and stale-response behavior remain **unverified live**; their local fixture tests do not establish live verification.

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

| Check                                                                                 | Result                                                                                                                                                                                           |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Foundation `npm run check` (before context-details increment)                         | Pass: ESLint with zero warnings, Prettier, 43 tests, TypeScript, and frontend build                                                                                                              |
| Latest local test run                                                                 | 216 passing tests across 10 files on Vitest 5.1.0; includes undeployed description references and expanded reliability regressions; all mocked                                                   |
| Installed `@forge/manifest` local validator                                           | Pass: `success: true`, no errors                                                                                                                                                                 |
| Root package/lockfile metadata comparison                                             | Pass                                                                                                                                                                                             |
| Frontend asset scan for Forge credential variable names and backend `api.asUser` code | No matches                                                                                                                                                                                       |
| `npm run forge:lint -- --environment development`                                     | Pass: no issues found                                                                                                                                                                            |
| App registration                                                                      | Complete: real ID in manifest; ContextGuard Development Developer Space                                                                                                                          |
| `npm run forge:deploy`                                                                | Pass: current development version 2.3.0, exit 0; new functionality live-unverified. Prior 2.2.0 initial single-page blocker happy path verified by user                                          |
| `npm run forge:install`                                                               | Pass: installed in Jira on `contextguard-dev.atlassian.net`, development environment                                                                                                             |
| `npm exec forge -- install list --json`                                               | Pass: development, major version 2 (Latest), status Up-to-date                                                                                                                                   |
| Project navigation / ContextGuard page / empty-state rendering                        | Verified by the user's manual browser report in Atlas Payments (PAY), with the Dev badge visible                                                                                                 |
| Minimal test-data creation / saved-field verification                                 | Complete by user's manual browser report: version `10000`, PAY-1, and PAY-2; both Task GETs returned HTTP 200 and all checks passed                                                              |
| Jira project-page rendering / fix-version discovery and selection                     | Verified by the user's manual end-to-end app report: Atlas Payments v4.2, Unreleased                                                                                                             |
| Live selected-version issue retrieval / basic issue-field rendering                   | Verified by the user's manual end-to-end app report: 2 issues; PAY-1/PAY-2; correct summaries, Task, To Do, owners displayed                                                                     |
| Development 2.2.0 baseline UI / blocker nonmatch / coverage display                   | User screenshot report: 2 visible issues, 1 page, no more visible results, No labels/Unresolved, 2 evaluated/0 not evaluated, no matching blockers; evidence/timestamps render; no verdict/score |
| Refresh issues                                                                        | Success path manually verified: 04/11/2026, 16:22:57, one critical PAY-1 finding retained; failure handling unverified live                                                                      |
| Backend request evidence                                                              | Successful live app read path reported by user; raw resolver traces/statuses not independently inspected by assistant                                                                            |

Behavior checks cover cross-project rejection, missing Browse Projects permission, malformed/JQL-injection IDs, cursor pagination and incomplete pages, user-context calls, safe errors, empty results, navigation, refresh after access loss, and late responses after switching releases. These are fixture tests, not deployed integration tests.

### Installation verification — 2026-11-04 (historical installation-time results)

- Installed the Forge development build (version **2.0.0** at installation time) in Jira on **contextguard-dev.atlassian.net**. The consent prompt requested only `read:jira-work`, matching the user's explicit approval. No additional scopes were requested or granted.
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

## Phase 2 — Context collection

- [x] Implement and locally check the approved description-reference slice under existing `read:jira-work`: literal source-description hyperlinks, typed evidence/coverage, compact details/selection, and reliability regressions. Approved development deployment **2.3.0** complete; **new functionality remains live-unverified**.
- [x] Implement and locally verify the authorized Jira-only labels/resolution/evidence/coverage increment (97 tests); deployed to development as 2.1.0 after explicit approval.
- [x] Live-verify the reported 2.1.0 UI observations: PAY summaries, expanded details, No labels, Unresolved, issue-specific evidence links, collection timestamps, status, and owner rendering.
- [x] Live-verify reported 2.2.0 baseline UI: version loads, two visible issues, one page, no more visible results, No labels/Unresolved, evidence links/timestamps rendering, two evaluated/nonmatching issues, and no verdict/score.
- [x] Manually verify the 2.2.0 Refresh issues success path and **View blocker evidence for PAY-1** navigation, based on the user's interaction report.
- [ ] Live-verify raw API field parity, missing-evidence behavior, multi-page retrieval, and refresh failure handling; these remain explicitly unverified live. Other evidence controls are not covered by the PAY-1 blocker-link report.
- [ ] Implement Jira, Confluence, Bitbucket, and Teamwork Graph collectors with graceful source degradation.
- [ ] Define shared context, issue, decision, claim, PR, dependency, person, team, evidence, and finding types.
- [ ] Normalise and persist permission-aware snapshots in Forge Storage.
- [ ] Show a grouped context map, unavailable sources, freshness, and refresh time.

## Phase 3 — Risk engine

- [x] Implement and locally test the first exact-label/null-resolution blocker rule, evidence-linked findings, and compact UI; deployed development 2.2.0. Baseline and positive PAY-1 happy-path observations live-verified; no score or readiness verdict.
- [x] Complete initial single-page positive blocker happy-path validation: one critical PAY-1 finding, finding content/evidence rendering, manually verified blocker navigation and refresh success, and live-observed PAY-2 nonmatching control. Based on user reports, not comprehensive live validation.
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
- The user-selected site is `contextguard-dev.atlassian.net`; Forge login, registration, lint, development deployment, and approved development installation are complete. The user manually verified ContextGuard navigation, page/empty-state rendering, fix-version discovery/selection, live selected-version issue retrieval, basic issue fields, and the limited 2.2.0 single-page blocker-rule happy path in PAY. Refresh success and PAY-1 blocker evidence navigation are manually verified. Raw API field parity, missing-evidence behavior, multi-page retrieval, and refresh failure handling remain explicitly unverified live; backend traces have not been independently inspected by the assistant. The manifest remains unchanged with only `read:jira-work`.
