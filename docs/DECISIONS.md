# Architecture and implementation decisions

## 2026-12-13 — Use Jira's link status when Teamwork Graph breaks

**Context:** From 21:27 on 2026-12-13, every Teamwork Graph query failed, in development and in the unchanged production version. The demo release lost its dependency and scored 55 instead of 35. Jira's issue search, which ContextGuard already calls, returns each linked issue's status.

**Decision:** Teamwork Graph stays the main source. When it breaks (`graphql-error`, `upstream-error`, `rate-limited`, `response-limit`, `malformed`, or too slow), use the status Jira returned with the "is blocked by" link. The finding keeps the same rule and 20 points, credits Jira as its evidence, and the source stays partial. Stop waiting for Teamwork Graph after 15 seconds, because Forge ends a panel request at 25.

**Not covered:** a sign-in or access refusal, and a dependency Teamwork Graph answered without, are never replaced by Jira's status. A missing or unknown status stays not evaluated.

**Alternatives:** Waiting for a fix was rejected because judges may test during the outage. Replacing Teamwork Graph with Jira links was rejected because it would hide whether the graph works.

**Consequences:** No new permission or request. With Teamwork Graph down, the demo scores 35 / 100 in the panel and in Rovo on development `7.6.0`.

## 2026-12-12 — Rovo agent answers in every environment; AI panel stays development-only (R4 settled)

**Context:** Judges appear to install the app from a link, and Forge describes links for production apps only. The agent answered "not enabled" outside development. Testing on sample projects also showed that Rovo sends "Mobile Dev Version 1.0" as the release with no project (3 of 3 tries), so the agent asked for a project the user had already named.

**Decision:** Remove the environment check from the Rovo report. It reads as the user and makes no Forge LLM call, so D8 does not apply to it. Keep the check on AI claim candidates. Where they are off, the reply says that differences in meaning were not checked, and does not point to the panel. When no project is given or open, match the start of the release text against full project names and keys with one Jira search; the longest match wins, and a tie or incomplete search still asks.

**Alternatives:** Changing only the prompt was rejected: it already describes this split and Rovo did not follow it.

**Consequences:** Deployed to development as `6.8.0`, where the project fix passed 3 of 3 live tries. Not yet run outside development. If a different project's page is open, that project is still used; the reply names it and offers its releases.

## 2026-12-12 — Retry a failed Teamwork Graph query once and disclose unread issues

**Context:** In 5 of 7 live Rovo reports on `6.6.0`, one Teamwork Graph query failed with `OperationNotSupported` from Atlassian's service while the next one succeeded. Separately, issues beyond the 15-request limit were never queried, yet dependencies were reported as fully checked.

**Decision:** Retry `graphql-error` and `upstream-error` once after 300 ms, counted in the existing limit of 15 requests. Don't retry access, sign-in, rate-limit, oversized or malformed responses. Count issues and result pages that a limit left unread, and mark the source partial. Log the query's position, the retry outcome and Atlassian's request ID.

**Alternatives:** More retries or a longer pause would use up requests and time that other issues need. Raising the request limit would hide the problem without fixing it.

**Consequences:** On `6.7.0`, 10 of 10 Rovo reports had complete dependencies, with 3 errors recovered. On a release with 15 or more issues, a retry can use the request another issue needed; that issue is then disclosed as unread. The panel uses the same code.

## 2026-12-12 — Phase 5: one read-only Rovo action with a reply written in code (R1 to R4)

**Context:** The plan listed separate context, risk and drift actions. Rovo's model chooses the action and extracts its inputs, and passes project context only when chat is opened on a Jira issue.

**Decision:**

- **R1:** one action, `get-release-risk-report`, because the risk report already includes drift findings.
- **R2:** a fixed headline, "Not ready" or "Needs review", based on the findings. It never says a release is safe to ship.
- **R3:** leave out AI claim candidates, because data handling is unconfirmed (D8).
- **R4:** limit the agent to the development environment for now. Settled later the same day; see the entry above.

Code writes the whole reply, and the panel's collectors and rules are reused unchanged. Inputs from the model are used only to look up names, never for access decisions or in JQL.

**Consequences:** The agent and panel give the same score for the same evidence. The agent does not report conflicts found by the AI panel. Rovo is told to repeat the reply unchanged, but this can't be enforced.

## 2026-12-05 — Cap release Confluence aggregation at 5 pages and trigger explicitly

**Context:** Aggregating Confluence pages referenced across a release's Jira issues could otherwise trigger unbounded Confluence reads or hit rate/latency limits if run automatically on every release load.

**Decision:** Add an explicit user-triggered resolver `getReleaseConfluencePages` (via **Collect referenced Confluence pages**) rather than automatically crawling Confluence on `getReleaseIssues`. Re-validate project/release/serverInfo on the backend, scan at most `2` Jira search pages (`MAX_JIRA_PAGES_FOR_CONFLUENCE`), deduplicate references by `pageId`, and cap fetching at `RELEASE_CONFLUENCE_PAGE_CAP = 5` sequentially (stopping early on `not-connected`, `authentication-required`, or `rate-limited`). Excess pages are recorded as `not-collected` (`limit-reached`).

**Staleness policy (`staleRequirements`):** Without inventing an uncollected "review date" field, evaluate collected Confluence pages against: (1) `> 90` days since `modifiedAt` relative to `collectionWindow.lastCollectedAt`, or (2) `modifiedAt` newer than a referencing `Done` issue's `updatedAt` (`medium`, `-5` pts). Missing metadata, cap-limited, denied, failed, or unrequested pages are marked `not-evaluated`.

**Consequences:** Preserves existing `getReleaseIssues` and snapshot fast paths, keeps Confluence API calls bounded (`<= 25` GETs worst-case, `<= 15` typical), and avoids false staleness findings when evidence is unavailable. Live deployment and verification remain pending separate approval.

## 2026-11-07 — Extend Jira evidence and shared context without granting new source access

**Context:** The user authorized sequential Phase 2 implementation and testing, with prior scope/installation/deployment approval boundaries still in force. Current Jira evidence supports a safe first increment; the other sources and storage need separate access design.

**Decision:** Extend the existing invoking-user enhanced search with reporter, issue links, parent/subtasks, fix versions and comment fields. Normalize these into a typed optional `jiraContext` so older fixtures/observations remain explicitly unavailable rather than fabricated empty results. Preserve returned link direction/type and source evidence/time; do not classify links as blockers or dependencies. Add bounded plain description/comment text extraction and inspect only the first explicit ADF “Acceptance criteria” heading as a documented criteria source. Absence in that section is not absence across custom fields or other sources. Do not guess a custom-field ID, infer approval or fetch linked targets.

**Evidence boundaries:** Limit text to 20,000 characters, 1,000 elements and depth 24; inspect at most 100 items per returned list. Comment text shares an additional 20,000-character budget per issue so many long comments cannot each consume the full text limit. Preserve usable partial evidence and disclose omitted/uninspected content. Comments are the returned page, with visible total/continuation or unknown coverage, not a complete conversation. Participants are only returned assignee/reporter/comment authors, deduplicated by account identity rather than display name. Do not return emails/raw profile objects. Null descriptions are explicitly empty; invalid/null comment bodies remain unavailable. Invalid calendar dates are not valid activity timestamps.

**Shared model/UI:** Define Phase 2 contracts and a pure assembler over normalized source observations; keep source unavailable/denied/error/partial states and successful collection times distinct. The grouped view uses current merged Jira observations. Other-source fixtures test model/UI behavior without becoming runtime fallback data. Claim/finding contracts do not implement extraction, new rules, scores, approval, classification or readiness.

**Consequences:** Existing release/project access checks, label blocker evaluation and request-generation guards remain intact. The local increment is tested but undeployed/live-unverified. The concrete Confluence read-scope/compatibility proposal is in [PHASE2_ACCESS_PROPOSAL.md](PHASE2_ACCESS_PROPOSAL.md); it has not been applied. No non-Jira collector, snapshot write, dependency change, scope, installation, deployment, new demo data or Jira/Confluence edit is introduced. Full comments/history, custom-field mapping, longer cursor cycles/changing-page behavior and full multi-source integration remain unimplemented or unverified as recorded in status.

## 2026-11-04 — Represent explicit description hyperlinks without collecting targets

**Context:** The user authorized a local Jira-only description-reference slice after reliability regressions, with no new scopes, target fetching, storage, LLMs, data edits, or deployment. A hyperlink does not establish a decision/requirement classification or approval.

**Decision:** Add only `description` to the existing invoking-user enhanced search. Use a bounded structural ADF extractor for text link marks and URL inline cards, retaining source issue/evidence/time and original hyperlink/path/text per occurrence. Recognize explicit page-ID URL forms only. Before UI navigation, scope absolute candidates to `view.getContext().siteUrl`, merge relative/same-origin duplicates per source issue and page ID, and normalize navigation. UI site context is never backend authorization. Keep references inside existing issue details with total count and transient selection, literal **references** semantics, and uncollected/unverified target disclaimers.

**Reason:** This provides an evidence-bound issue-to-source edge without implying target access, content, classification, stronger relationships or readiness. Missing/malformed evidence stays distinct from a successful empty collection. Unsupported links alone are exclusions, not failed collection or partial traversal. Structural fragments, unknown nodes and traversal limits make extraction partial; preserve usable references and inspected-only counts. Bound inspection to 1,000 elements, depth 24 and 200 hyperlink occurrences, and disclose those limits and Jira index-freshness uncertainty.

**Consequences:** No remote-link or Confluence API calls, title/approval inference, graph, persistent selection or snapshots. Full ADF schema validation, long cursor cycles and changing-page behavior remain gaps. Existing request-generation guards passed new local races; failed continuation now explicitly labels retained previous evidence. Local tests do not establish live coverage; development deployment requires separate approval. Actual Confluence reads need a later approved access design.

## 2026-11-03 — Complete the local foundation before cloud setup

**Context:** The repository contained only specifications and a Python `.venv`. The user has no Atlassian development site and explicitly requested local implementation, tests, and build before authentication or installation approval.

**Decision:** Implement Phase 1 locally and leave registration, deployment, installation, and actual-site checks incomplete. Include a clearly marked sentinel app ID until authenticated `forge register contextguard` replaces it.

**Reason:** A real app ID and site cannot be invented. The prompt requires each phase to be verified before moving on.

**Alternatives considered:** Generating a fake app registration, claiming deployment from local tests, or starting later phases without passing the phase gate.

**Consequences:** Local source/build verification can finish now; Phase 1 acceptance remains pending cloud verification. Later-phase files are added when implemented, rather than as empty scaffolding.

## 2026-11-03 — Use npm locally with the existing Python environment activated

**Context:** The user requested `.venv` for new packages; the required Forge stack is Node.js/TypeScript.

**Decision:** Activate `.venv` for installation commands and install JavaScript dependencies in project-local `node_modules` with a lockfile. No Python dependencies or global packages are needed. Pin a host-compatible Forge CLI 14.2.0 while documenting the current CLI's newer Node requirement.

**Reason:** Python virtual environments do not manage JavaScript modules. Local npm installation isolates the required toolchain without changing the global environment.

**Alternatives considered:** Global Forge CLI installation or adding an unnecessary Python service.

**Consequences:** Use npm scripts or `npm exec forge` from this directory. Cloud setup may require updating Node and the CLI to meet the latest documented requirements.

## 2026-11-03 — Restrict Phase 1 reads to the current project and user

**Context:** A client can modify request payloads; linked releases and issues may span projects or contain restricted data.

**Decision:** Validate the Forge-context project, Browse Projects access, release-project membership, and numeric IDs. Use only `api.asUser()`. Query fix versions or the epic root plus immediate children, always constrained to the project, with explicit pagination.

**Reason:** This provides a small, testable foundation with no elevated data access or silent truncation. Issue security continues to be enforced by Jira.

**Alternatives considered:** `asApp()` requests, arbitrary frontend JQL, a hard-coded epic custom field/name, or unbounded recursive collection.

**Consequences:** Hierarchy level identifies epics independent of translated type names. Cross-project children, recursive descendants, and deployment-issue selection need explicit later work. The UI discloses the visible scope and does not infer release safety.

## 2026-11-03 — Follow the authoritative plan when risk-phase details differ

**Context:** The prompt calls stale requirements a fifth Phase 3 rule while the authoritative plan lists decision drift among its five MVP checks. Its sample score also disagrees with its itemised deductions.

**Decision:** Track stale requirements in Phase 3 and decision drift in Phase 4, ensuring the final MVP contains both. Compute scores from the stated formula and deductions rather than copying the inconsistent example score.

**Reason:** This satisfies the phase ordering while preserving the plan's intended MVP and transparent scoring.

**Alternatives considered:** Dropping drift or duplicating an unsupported score of 68.

**Consequences:** These rules remain unimplemented until their phases; tests will use calculated expected scores.

## 2026-11-03 — Isolate ContextGuard source control

**Context:** The projects directory has an existing parent Git repository with unrelated modified and untracked work. Phase 1 requires Git configuration.

**Decision:** Initialise a separate local Git repository inside ContextGuard on `main`, with app-specific ignore rules. Do not change the parent repository's existing work or configure a remote without a selected destination.

**Reason:** This makes ContextGuard reviewable independently and avoids staging unrelated projects.

**Alternatives considered:** Relying on the parent repository or staging the whole workspace.

**Consequences:** A remote and GitHub publication remain pending. The existing specification files stay intact.

## 2026-11-03 — Upgrade the test runner and record unresolved vendor advisories

**Context:** The installed dependency graph reported security advisories, including the original Vitest worker dependency. Forge CLI 15 requires a newer Node patch than the host, and npm's proposed forced fixes also include breaking Atlassian SDK/tool downgrades.

**Decision:** Apply compatible `npm audit fix`, explicitly upgrade to Node-compatible Vitest 5.1.0, rerun checks, and record remaining audit findings. Keep the host-compatible Forge CLI for local work and document the supported Node/CLI update for cloud setup. Do not force broad vendor downgrades or introduce unverified transitive overrides.

**Reason:** This removes the test-runner advisories while preserving a testable foundation and accurately disclosing unresolved dependency risk.

**Alternatives considered:** Ignoring the audit, using `npm audit fix --force`, or installing a CLI whose Node engine the host does not satisfy.

**Consequences:** Dependency security remains a documented gap before production/MVP sign-off. Local tests, manifest validation, and builds cannot substitute for an authenticated Forge lint or installed-site verification.

## 2026-11-04 — Permit TypeScript emission for Forge packaging

**Context:** The first development deployment passed lint but failed during backend packaging because Forge's TypeScript loader inherited `noEmit: true` from the root configuration.

**Decision:** Enable emission in the root TypeScript configuration. Keep `tsc --noEmit` in the `typecheck` script, and use Vite for the frontend build.

**Reason:** Forge's backend bundler needs JavaScript output from TypeScript, while local type checks only need diagnostics.

**Alternatives considered:** A second TypeScript configuration with a custom Forge bundler override.

**Consequences:** Deployment validates the actual Forge packaging path. Run local checks through the package scripts to avoid writing standalone JavaScript beside the source files.

## 2026-11-04 — Preserve field knowledge and visible-page coverage in Jira context

**Context:** The user authorized a local Jira-only increment using the existing scope and dataset. A missing or malformed field must not look explicitly empty, and paginated user-filtered results are not an entire release inventory.

**Decision:** Normalize labels and resolution into typed available/unavailable states, preserving empty arrays and null only when explicitly returned. Keep absent owner data unavailable. Add per-issue Jira evidence and collection time, and report deduplicated visible counts, pages retrieved, continuation status, and the first/latest page collection times. Later duplicate issue IDs replace earlier observations while retaining their own latest collection time. Preserve returned status category without inferring it from a display name.

**Reason:** This exposes the evidence's actual coverage and knowledge boundaries without adding a risk verdict, extra scopes, or persistent storage.

**Alternatives considered:** Defaulting unavailable labels to an empty list, treating missing resolution as unresolved, or labeling exhausted visible pages as every issue in the release.

**Consequences:** Multi-page observations are not an atomic snapshot. Local fixture tests and build/lint checks do not mark the new context UI or Refresh issues behavior live-verified. Deployment requires separate user approval.

## 2026-11-04 — Evaluate one evidence-linked blocker rule over current visible context

**Context:** The user authorized a local Jira-only rule before the full multi-source risk engine, with no readiness verdict, score, additional scopes, or Jira changes.

**Decision:** Put the pure evaluator in `src/shared/risk/openBlockers.ts` with narrow typed findings and per-issue match/no-match/not-evaluated outcomes. The UI derives the report from the currently retrieved, merged issues; no additional resolver, request, cache, or independent risk state is introduced. Deduplicate by rule and issue ID, using the last retrieved observation just as the existing pagination merge does. Require exact case-sensitive `release-blocker` and explicit null resolution for a finding, plus a valid identity, collection time, and canonical issue evidence link. Use the plan's critical severity without score deductions.

**Reason:** This reuses permission-checked context and existing refresh/selection protections. Known labels without the exact label establish no match without needing resolution. Missing/invalid labels, or unavailable/invalid resolution on a labelled issue, stay not evaluated. No status name or category implies resolution. Finding evidence is validated before it is displayed as a finding or navigated from its card.

**Alternatives considered:** Per-page risk reports requiring another merge protocol, inferring unresolved from absent resolution, or creating a full scored release report from one rule.

**Consequences:** Only retrieved visible issues are evaluated; incomplete pages and inaccessible work remain outside the report. Exhausting visible pages does not establish release readiness. The shared pure module can be reused by a future backend engine; it is not a new risk-report API or the full planned `RiskFinding` model. Matching linked blockers, other rules, persistence, and scoring remain out of scope. New rule/UI behavior is locally tested only and requires explicit deployment approval.

## 2026-12-07 — Add bounded invoking-user Teamwork Graph dependency readiness

**Context:** Live schema pre-check against `https://contextguard-dev.atlassian.net/gateway/api/graphql/twg` confirmed Teamwork Graph Preview is enabled and Curated Query `jiraWorkItemHierarchy(kinds: [BLOCKED_BY])` exposes Jira work-item blocking status without requiring Persisted Cypher (`customQuery`), user/team/Confluence/goal/PR scopes, external OAuth providers, or Forge Remote. Bitbucket remains deferred.

**Decision:** Add only `read:graph:issue:jira` to `manifest.yml`, implement `src/backend/collectors/teamworkGraph.client.ts` (`api.asUser().requestTeamworkGraph`, operation name `contextguard_dependencyReadiness`) and `TeamworkGraphCollector` (`MAX_JIRA_PAGES_FOR_DEPENDENCIES = 2`, `TEAMWORK_GRAPH_DEPENDENCY_CAP = 10`, `TEAMWORK_GRAPH_MAX_REQUESTS = 15`, `TEAMWORK_GRAPH_PAGE_SIZE = 25`), expose explicit user-triggered `getReleaseDependencies`, evaluate cross-release `dependency-not-ready` findings (`critical`, `−20` deduction in `src/shared/risk/dependencyReadiness.ts`), and render explicit collection/disclosure UI in `App.tsx` and `ContextMap.tsx`.

**Reason:** Server-constructed Jira issue ARIs prevent arbitrary GraphQL/ARI injection, excluding in-release issue IDs avoids double-deducting against `openBlockers` (`−25`), and treating omitted/inaccessible, ambiguous, denied, failed, capped, and unrequested targets as `not-evaluated` prevents false readiness assurance. No Teamwork Graph data is written to Forge KVS snapshots.

**Alternatives considered:** Persisted Cypher (`customQuery`), direct Bitbucket Forge Remote / second app, or broad Teamwork Graph scopes (`read:graph:user`, `read:graph:team`, `read:graph:pull-request`).

**Consequences:** Adding `read:graph:issue:jira` is a permission change requiring explicit user approval to run `forge deploy --environment development` and `forge install --upgrade --environment development` (major version `4.9.0` → `5.0.0`) before live testing on `contextguard-dev.atlassian.net`. Only mocked local Vitest coverage exists until live verification completes.

## 2026-12-07 — Omit non-null `edges.cursor`, add safe GraphQL diagnostics, and group source query failures

**Context:** Live `5.0.0` testing and controlled progressive queries against `/gateway/api/graphql/twg` proved that queries with `BLOCKED_BY` edges failed with `NullValueInNonNullableField` at `jiraWorkItemHierarchy.edges[0].cursor`, whereas omitting `edges.cursor` succeeded with every `JiraWorkItem` readiness field (`id`, `key`, `summary`, `issueId`, `webUrl`, `resolvedAt`, `status`, `statusCategory`) intact and `pageInfo { hasNextPage endCursor }` preserved. Additionally, `PAY-122` query failure previously fanned out into `12` individual `"failed"` targets with `cappedCount: 0`.

**Decision:** Remove `edges.cursor` from `DEPENDENCY_READINESS_QUERY`, log sanitized structural GraphQL error metadata (`path` and allowlisted `extensions` tokens only, omitting free-text `message`, summaries, and user identities), retain usable partial `jiraWorkItemHierarchy` edge nodes when at least one valid `node` resolves alongside field-level errors, and group failed source-issue queries (`sourceFailures`, marking uncollected hinted targets `not-collected` / `source-query-failed` within remaining cap and `limit-reached` beyond cap `10`).

**Reason:** Eliminates the server-side `NullValueInNonNullableField` bubbling without changing `manifest.yml` scopes, preserves fail-closed `not-evaluated` semantics on partial/missing edges, prevents misleading `1-to-N` dependency failure fan-out, and keeps cap accounting exact.

**Consequences:** Ready for patch deployment (`npm run forge:deploy` to `development`, no scope or consent change) and live re-verification of resolved `collected` `−20` / `done` / `limit-reached` flows.

## 2026-12-07 — Phase 4 Increment 1: deterministic read-only decision drift over collected evidence

**Context:** After live-verifying Teamwork Graph `5.1.0`, the next scope-free increment adds deterministic Phase 4 decision-drift foundations strictly over already-collected Jira, Confluence, Teamwork Graph, and Forge KVS snapshot data without external LLM calls, `manifest.yml` changes, or `SnapshotIssue` schema modifications.

**Decision:** Add `src/shared/types/drift.ts`, `src/shared/drift/pageCues.ts`, `src/shared/drift/decisionDrift.ts`, `src/shared/drift/snapshotDrift.ts`, and `DecisionDriftPanel.tsx` / `SnapshotComparison.tsx` callouts covering `decision-superseded` (`high`, `−15`), `decision-changed-after-work` (`medium`, `−10` on explicit decision/spec `v>1` pages modified after `In Progress` work, suppressing overlapping `stale-requirement` `−5` on the same page), `done-work-unready-dependency` (`medium`, `0` additional impact), and `snapshot-commitment-drift` (`0` score impact). Leave `ConfluencePageData.classification` strictly `'unverified'` and `SnapshotIssue` unchanged.

**Reason:** Preserves fail-closed `not-evaluated` behavior whenever evidence is uncollected/partial/truncated, prevents double-deductions across `stale-requirement` and `dependency-not-ready`, and keeps LLM claim extraction clearly separated behind future explicit approval.

**Consequences:** Tested locally via Vitest; requires explicit patch deployment approval to live-verify on `contextguard-dev.atlassian.net`.

## 2026-12-12 — Phase 4 semantic claims `6.1.0`: output cap and prompt targets (D10), non-current Confluence pages (D11)

**Context:** The `6.0.0` live verification (`IMPLEMENTATION_STATUS.md`) found four defects:

1. 5 of 9 model responses were rejected as `output-incomplete`.
2. Trashed Confluence pages were read as available, because Confluence returns 200 with `status: "trashed"`.
3. 240-character prose clipping was not disclosed.
4. Candidates were styled as risk findings.

The confirmed output cap in `6.0.0` was **1,500** tokens (`CLAIM_LIMITS.maxOutputTokens`, sent as `max_completion_tokens`). Haiku 5.5 allows 64K output tokens.

**Decision D10 (output budget):**

- Raise `maxOutputTokens` from 1,500 to **4,000**.
- Ask for less output (`claims-prompt.v2`, `CLAIM_PROMPT_TARGETS`): at most 8 claims and 2 relations per claim; subject 80, object and constraint 160, quote 200 and rationale 120 characters; compact JSON only.
- Keep the strict `claims.v1` validator on the original `CLAIM_LIMITS` bounds (12 claims, 3 relations, 300-character quotes).
- Keep the 20 s internal model timeout and the fail-closed rule: any finish other than a normal stop is rejected whole.
- Distinguish, in logs only, `stop` = `normal` / `length` / `other` / `timeout` / `rate-limited` / `unavailable`, plus `timeout` = `app` / `upstream`, `modelMs`, `outputChars` and the provider's `outputTokens`. The browser still sees only `output-incomplete` or `model-timeout`.

**Decision D11 (page status):** the shared Confluence reader accepts a page only when its `status` is exactly `current`.

- Any other status gives `unavailable` / `not-current`. A missing status gives `failed` / `malformed`.
- This applies equally to semantic claim input, normal collection and drift evidence. Archived and draft pages are excluded as well as trashed ones.

**Also (no decision change):**

- Clipped prose lines are recorded in `structuredMetadata.clippedProseLines` and disclosed to claims as `prose-line-limit`, which tiers candidates `needs-review`. The 240-character limit and the drift-facing `truncated` flag are unchanged.
- Extended on 2026-12-12 (still no decision change): headings clipped at 160 characters and Page Properties rows with a value clipped at 160 or a key clipped at 60 are recorded in `clippedHeadings` / `clippedPageProperties`. They are disclosed as `heading-limit` / `property-limit` when sent, and tier candidates `needs-review`. All clipping reasons are shown as one combined clause. Limits and drift behaviour are unchanged.
- Candidates move out of `.finding-list`. Danger styling is kept only for a `contradicts` relation, and the duplicate css-reset quote marks are removed.

**Reason:**

- D10: the rejections took a constant 6.8–7.3 s whatever the input size, which points to a fixed output length. 4,000 tokens at the implied rate (about 250 tokens/s) is about 16 s, inside the 20 s timeout and the 25 s resolver limit. Asking for fewer, shorter claims keeps typical output well below the cap. Loosening or tightening the validator would change the safety contract, so it stays as it was.
- D11: a non-current page is not evidence and should not be sent to a model (data minimisation). One check in the shared reader keeps every path consistent.

**Consequences:**

- Prepared locally, not deployed (expected minor version `6.1.0`; no manifest, scope or dependency change).
- A trashed, draft or archived page referenced by a release issue now shows as unavailable (`not-current`), and any drift rule it previously triggered becomes `not-evaluated`.
- The root cause of D10 stays "most likely" until the new `stop` and `outputTokens` logs are read after a deploy.
- Checks 4, 5, 7 and 14 must be re-verified live after an approved deploy.
- D8 is unchanged: the data-handling enquiry is unsent; development only, synthetic data only.

## 2026-12-12 — Phase 4 semantic claims Increment 2: Forge LLMs adapter, development-only (D1, D8, D9)

**Context:** Increment 1 shipped the opt-in pipeline behind a not-configured model. The user approved Forge LLMs (D1) with `claude-haiku-5-5` as the default and `claude-sonnet-5-5` as the documented step-up (D9). Under D8, live testing is limited to temporary synthetic dev data until Atlassian confirms data handling in writing.

**Decision:** Add `@forge/llm@1.1.1`, bump `@forge/api` to `^8.6.0` (required by `@forge/llm`; one deduplicated copy), and add a single manifest module `llm: [{ key: contextguard-claims, model: [claude] }]` with no scope, permission, egress or compatibility change. Implement `src/backend/ai/forgeLlmClaimModel.ts`:

- one non-streaming `chat` call per page: system and user messages plus `max_completion_tokens`, with no `temperature`, `top_p` or tools
- finish reasons `stop`/`end_turn`/`stop_sequence` count as complete; `length`/`max_tokens` count as cut off; anything else is rejected
- HTTP 429 maps to `model-rate-limited`, 408/504 to `model-timeout`, and everything else to `model-unavailable`; error text is never read out
- **D8 is enforced in code:** the model reports `configured` only when `getAppContext().environmentType` is `DEVELOPMENT`. Any other environment, or any failure to read it, reports `not-configured` and reads or sends nothing.

The UI disclosure states "Development testing only … Data-handling terms … awaiting written confirmation". The strict validator, verbatim-evidence checks, redaction, allowlist, 20,000-character cap, 20 s resolver timeout and zero score impact are unchanged.

**Open item (D8), not resolved:** Atlassian has not confirmed in writing where inference runs, how long prompts and completions are retained and by whom, whether content is used for training, whether Bedrock or the model provider can see app content, or the Marketplace data-handling terms. The enquiry is drafted in `docs/FORGE_LLMS_DATA_HANDLING_ENQUIRY.md` (not yet sent). Until it is answered: synthetic dev data only; not enabled or advertised for real releases or production.

**Consequences:** Deployed to `development` as **6.0.0** (`--approve MAJOR_VERSION_RULE`, "usage of core:llm module"; Runs on Atlassian eligible). The installation was upgraded to **Version 6, Up-to-date** (Jira required, Confluence); the CLI prompt listed no scopes. Live verification was done later on 2026-12-12 and found four defects (`IMPLEMENTATION_STATUS.md`); fixes are recorded as D10 and D11 above.

## 2026-12-12 — Phase 4 semantic claims Increment 1: opt-in foundation behind a not-configured model

**Context:** With deterministic decision drift complete and live-verified through `5.8.0`, the next step is opt-in LLM semantic claim extraction that complements (never replaces) the rules. Forge LLMs was verified against official Atlassian sources (GA on 29 July 2026; no egress; Runs on Atlassian preserved; adding the `llm` module forces a major version and admin approval; residency, retention and training terms not stated; UI resolver runtime 25 s). See `docs/PHASE4_SEMANTIC_CLAIMS_PLAN.md` §4.1.

**Decision:** Build the whole pipeline locally behind a provider-neutral `ClaimModel` interface and ship only `notConfiguredClaimModel` (no `manifest.yml`, scope, dependency or connector change; no deploy). The browser sends only `{ release, pageId, expectedVersion }`. The backend resolves the project from the Forge context, requires the page to be a release reference within the 5-page cap, re-reads that single page as the user with the existing fixed routes, and refuses version drift (`stale-collection`). It sends only an allowlist of sanitised segments: structured metadata, labels, headings, unquoted prose lines, and each referencing issue's summary, status and mention-free acceptance criteria. Emails, account IDs, URLs and tokens are redacted; there is a 20,000-character cap with a fixed trim order. The resolver validates output against a strict schema, drops any claim whose quoted evidence is not verbatim in the cited segment, and tiers candidates in ContextGuard code (`needs-review` / `advisory` / `corroborated`, all unscored). Results are returned and never stored; review marks are session-only. AC redaction uses new opt-in `extractJiraText` options so deterministic rules keep their defaults (D2–D7).

**Reason:** Lets the UX, contracts, data minimisation and validation be reviewed and tested before any customer content reaches a model, and keeps provider choice and consent (D1, D8, Increment 2) separate and explicit.

**Consequences:** `npm run check` passes (58 test files, 834 tests). With no model configured, the new section explains that analysis is unavailable and sends nothing; the resolver reads no Jira or Confluence data in that state. Increment 2 (`@forge/llm`, `llm` module, major-version deploy, admin consent, live verification) requires separate approval and a D8 decision on unstated residency and retention terms.

## 2026-12-08 — Phase 4 Increment 2: deterministic decision-drift precision and version-history awareness

**Context:** Live `5.2.0` verification proved Increment 1 worked cleanly over basic titles, labels, and fallback text lines, but Confluence pages can also express status and document type through ADF status macros, Page Properties (`details`) macros, metadata tables, explicit ADF headings, and `/versions` history metadata, while generic prose or quoted/historical mentions require stronger false-positive guards.

**Decision:** Add bounded ADF metadata extraction (`src/shared/context/adfMetadata.ts`), prioritize structured Confluence metadata (Page Properties/tables → status macros → labels → explicit title cues → ADF headings) ahead of the retained bounded text-marker fallback (`src/shared/drift/pageCues.ts`), sanitize version-comment status markers without storing raw comments or `authorId` in `ConfluenceCollector`, record explicit `pageVersion`/`location`/`structured`/`pageClassification` provenance separately on `DriftEvaluation` (keeping `ConfluencePageData.classification` strictly `'unverified'`), exclude `blockquote`/`codeBlock`/quoted/historical/negated text and generic common-word pages, and mark unavailable/partial `/versions` metadata `not-evaluated` without crawling older page bodies or changing scopes/scoring.

**Reason:** Raises precision on real Confluence ADRs/specs, eliminates false positives from quoted/historical examples and casual wording, enriches operator explanations with page version, timestamp, cue location, affected Jira keys, and earliest superseded version when present in version metadata, and preserves `manifest.yml`, Forge KVS snapshots, and scoring invariants.

**Consequences:** Tested locally via Vitest and production build checks, then deployed to Forge `development` as `5.4.0` (commit `3c657c6`; installation `Version 5, Up-to-date`, no new scopes or consent prompts) and live-verified on `contextguard-dev.atlassian.net` on 2026-12-08: Page Properties `Superseded` raised `decision-superseded` (`−15`) with first-recorded-version provenance; a structured `Accepted` status overrode a conflicting body-text `Status: Superseded` line (`0` findings); casual, quoted, code, historical, and negated markers produced `0` findings; `decision-changed-after-work` (`−10`) tracked post-work versions `v2, v3` while keeping overlapping `stale-requirement` suppressed; the release scored `75 / 100` (`100 − 15 − 10`) with `Atlas Payments v4.2` unchanged at `65 / 100`, and the checked Forge log window was empty. All temporary Jira, Confluence, and Fix Version data was deleted and purged. See `IMPLEMENTATION_STATUS.md` (Phase 4 Increment 2) for the full evidence record.
