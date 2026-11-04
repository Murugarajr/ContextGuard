# ContextGuard implementation status

Updated: 2026-11-04. Specifications: `docs/implementation_plan.md` and `docs/codex_implementation_prompt.md`.

Work proceeds in phase order. A phase is complete only after its acceptance criteria have been verified; local checks do not substitute for a deployed-site check.

## Phase 1 — Forge foundation (local implementation verified; cloud acceptance pending)

- [x] Initialise local `contextguard` Forge app source.
- [x] Confirm Forge login and record the user-selected installation target: `contextguard-dev.atlassian.net`.
- [ ] Register its real app ID (sentinel is still explicitly marked TODO).
- [x] Configure TypeScript, ESLint, Prettier, package scripts, and a separate Git repository on `main`.
- [x] Create a Custom UI Jira project page, resource, resolver, and minimum read scope.
- [x] Implement fix-version and release-epic selection.
- [x] Implement and locally test invoking-user issue retrieval and release-project access validation.
- [x] Handle loading, empty, error, and permission-denied states.
- [x] Pass automated checks and local manifest validation.
- [ ] Pass full Forge lint (authenticated attempt stops at `App does not exist`; registration is required).
- [ ] Deploy and install on an Atlassian development site.
- [ ] Verify the page, resolver, release selector, issue list, and frontend secret boundary on that site.

### Files created or changed

- Forge/build/tooling: `manifest.yml`, `package.json`, `package-lock.json`, `tsconfig.json`, Vite/Vitest/ESLint/Prettier configuration, `.gitignore`, `.env.example`.
- Backend: `src/index.ts`, Jira client/collector/transport types, context resolver, access checks, input validation, and safe typed errors.
- Frontend: React entry point, `App.tsx`, release selector, empty/error states, request-state hook, and responsive CSS using Atlassian reset/tokens.
- Tests: Jira fixtures, resolver/access/pagination cases, invoking-user transport cases, bridge envelope handling, and UI behavior.
- Documentation: `README.md`, `DECISIONS.md`, `SUBMISSION.md`, this checklist, and `docs/DEVELOPMENT_SITE.md`.
- The two original specification documents were not modified.

### Verification and how to test

From the project directory with `source .venv/bin/activate`:

| Check                                                                                 | Result                                                                              |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run check`                                                                       | Pass: ESLint with zero warnings, Prettier, 43 tests, TypeScript, and frontend build |
| `npm run test`                                                                        | 43 passing tests across 4 files on Vitest 5.1.0                                     |
| Installed `@forge/manifest` local validator                                           | Pass: `success: true`, no errors                                                    |
| Root package/lockfile metadata comparison                                             | Pass                                                                                |
| Frontend asset scan for Forge credential variable names and backend `api.asUser` code | No matches                                                                          |
| `npm run forge:lint -- --environment development`                                     | Not verified: authenticated CLI stops at `App does not exist`; sentinel ID remains  |
| Registration / deploy / install / real Jira page                                      | Not attempted; account/terms decisions and installation approval remain pending     |

Behavior checks cover cross-project rejection, missing Browse Projects permission, malformed/JQL-injection IDs, cursor pagination and incomplete pages, user-context calls, safe errors, empty results, navigation, refresh after access loss, and late responses after switching releases. These are fixture tests, not deployed integration tests.

### Known gaps and next step

- The user supplied `contextguard-dev.atlassian.net` as the development installation target. `npm run forge:install` now selects that exact site. Follow `docs/DEVELOPMENT_SITE.md`; installation approval and actual-site checks remain pending.
- Phase 1 remains incomplete until full Forge lint and actual-site acceptance checks pass. Phase 2 has not started because the prompt requires phase acceptance before proceeding.
- The user upgraded the project to Forge CLI 15.0.0. Node.js 24.22.2 is available via nvm; use that runtime rather than the older system Node.
- Optional Forge CLI usage analytics was disabled locally for unattended checks. The user confirmed successful login, and the latest lint attempt reached Atlassian's authenticated app lookup.
- The 2026-11-03 audit snapshot, before the user's CLI 15 update, reported 53 dependency findings: 3 low, 28 moderate, 19 high, 3 critical. The runtime-only audit reported 9 findings (4 moderate, 5 high, 0 critical). Counts need refreshing for the updated toolchain. Atlassian SDK/tool dependencies retained upstream advisories; audit-proposed breaking downgrades/overrides were not applied blindly. Dependency security remains a gap before production/MVP sign-off. Reproduce with `npm audit` and `npm audit --omit=dev`.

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
- The user-selected site is `contextguard-dev.atlassian.net`; Forge login is confirmed. App registration and installation verification remain pending.
