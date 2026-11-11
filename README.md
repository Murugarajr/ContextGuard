# ContextGuard

**First live-observed successful selected-page collection — 11/11/2026, 23:30:17, development 3.1.0:** one authorised retry for **PAY-1 → Confluence page 229702** returned page evidence (229702 · Template - Decision documentation, version 1; text partial, `unsupported-node`; 0 visible labels; 1 visible version; UI-derived three Confluence GETs). The prior `site-unavailable` failure was not reproduced; the `serverInfo` prerequisite is not UI-observable and is inferred only from collection proceeding. PAY-1 remains a critical release blocker and PAY-2 a blocker non-match. This is one successful collection, not comprehensive Phase 2 verification: it establishes no decision classification, issue-to-decision meaning, release readiness, complete history, broad Confluence access, all-node support, pagination behaviour, repeated-run reliability or failure-branch behaviour. Target classification is unverified; Phase 2 remains incomplete. Observation: `.cache/development-confluence-live-test/retry-2026-11-11-observation.json`; details in [the selected-page document](docs/CONFLUENCE_SELECTED_PAGE.md) and [the trusted-site investigation and repair](docs/TRUSTED_SITE_METADATA_INVESTIGATION.md). A separate read-only observation at 11/11/2026, 23:37:06 showed the **PAY-2 no-reference control**: 0 supported references, "No supported Confluence references in this collected description.", no Confluence panel, control, timestamp, page evidence, labels or history for PAY-2, PAY-2 still a blocker non-match, blocker check still 2 evaluated / 0 not evaluated; one observed Jira-only control case, not proof of all Jira-only paths, and not proof the description is empty. A separately authorised **paired Collect + Refresh** on PAY-1 → page 229702 (11/11/2026, 23:42:11 and 23:42:43) returned identical page evidence both times, with the refresh hiding prior evidence while loading and replacing every collection timestamp; one paired observation, six UI-derived Confluence GETs within a ten-GET bound, not comprehensive stale-response, failure-branch, pagination or repeated-run verification. The earlier 07/11/2026, 23:37:54 attempt on 3.0.0 returned **unavailable: Trusted Jira site metadata is unavailable; Confluence was not requested**, a prerequisite failure that led to the repair.

ContextGuard helps delivery leads answer: **Can we release safely, and has anything changed since we agreed to build it?** Work status alone misses changing decisions, dependencies, and missing evidence. The planned product connects those sources into an explained release-confidence report.

ContextGuard was successfully deployed as **development 3.0.0** on 2026-11-07, and the serverInfo-based trusted-site identity repair as **development 3.1.0** on 2026-11-11 (the current development build; one successful selected-page collection observed on it on 2026-11-11, otherwise live-unverified). The separately approved existing **contextguard-dev.atlassian.net / Jira / development** installation upgrade succeeded; Forge metadata now verifies **Jira (Required), Confluence**, **major 3 (Latest), Up-to-date**, using the same installation ID after the separately approved optional Confluence connection. Installation JSON exposes only the major; exact 3.1.0 comes from the 2026-11-11 deployment receipt, and no post-deployment installation readback was performed. The prior 2.3.0 baseline is historical. All new functionality remains live-unverified. See [the deployment receipt and separate next-action proposal](IMPLEMENTATION_STATUS.md#optional-confluence-connection-receipt--2026-11-07). On 2026-11-05, the user verified the no-reference baseline, then supplied post-edit screenshots showing **one PAY-1 reference to page 229702**, PAY-2 with **zero references**, collection time **05/11/2026, 10:29:07**, one critical PAY-1 blocker and PAY-2 as an evaluated nonmatch. Source/target, literal relationship basis, occurrence count, extraction limits and uncollected/unverified-target disclaimer rendering are observed. The user confirmed PAY-1's saved hyperlink, retained label/fix version and PAY-2 not edited. The single-release refresh/reset/reselection happy path and both table issue-key links opening their corresponding Jira issues are now manually verified; exact destination URLs and same-tab/new-tab behavior were not reported. This is **not comprehensive live validation**. Reference/evidence-control navigation, multiple-reference selection, all-other-field preservation, raw API parity, missing/malformed/partial evidence, multi-page retrieval, and failure/stale-response scenarios remain unverified. PAY-1 blocker navigation was previously verified on 2.2.0, not newly tested on 2.3.0. Parent-frame/bridge, served-asset and credential-boundary review remain pending; the empty selected-context Console is only a bounded observation. See [actual results](IMPLEMENTATION_STATUS.md) and the [coverage report](docs/CONTEXT_COVERAGE_AND_NEXT_INCREMENT.md).

Implemented features:

- Forge Custom UI Jira project page using React and TypeScript.
- Project-scoped fix-version and epic selector with pagination.
- Release issue table showing issue key, summary, status, and owner, with Jira navigation.
- Refresh, loading, empty, error, permission-denied, and additional-page states.
- Backend validation, invoking-user Jira requests, release-project membership checks, and safe errors.
- Expandable per-issue labels/resolution/evidence details, unavailable-field states, page coverage, and collection times (2.1.0; limited UI observations live-verified).
- Unresolved-blocker check (development 2.2.0; initial single-page happy path live-verified): exact `release-blocker` label plus explicitly null resolution, with critical severity, evidence, collection time, and a recommended action. Unknown evidence is not evaluated in locally tested branches. Findings cover retrieved visible issues only and provide no readiness verdict or score; broader live cases remain unverified.
- Description references (development 2.3.0; no-reference baseline and one-reference rendering happy path live-observed; navigation/selection and other branches unverified): explicit supported ADF hyperlinks to same-site Confluence page URLs, with source evidence/time, deduplicated provenance, selectable references and known-empty/unavailable/partial states. The relationship means only that a hyperlink appears in the collected description; target content is not fetched and classification/access remain unverified. Unsupported links are excluded without implying collection failure. Extraction limits: 1,000 document elements, depth 24, 200 hyperlink occurrences.
- Expanded local reliability coverage for unavailable-evidence replacement, overlapping same-release refreshes, failed refresh recovery, and late pagination. Failed continuation explicitly labels retained previous partial evidence. Longer cursor cycles and changing-page scenarios remain open gaps.
- **Phase 2 work deployed in development 3.0.0, live-unverified:** bounded reporter/participant, issue-link direction/type, parent/subtask, fix-version, description-text, explicit criteria-section and comment-preview evidence. Missing/malformed/partial states remain explicit; links do not imply blocker/dependency readiness and a missing description heading does not prove absent criteria elsewhere.
- **Phase 2 work deployed in development 3.0.0, live-unverified:** shared multi-source contracts and pure release-context assembly, plus a compact grouped Jira context map. The grouped map does not aggregate selected-page Confluence evidence. The separate on-demand Confluence collector is implemented; Bitbucket, Teamwork Graph and persistence remain pending. See [current progress](IMPLEMENTATION_STATUS.md#phase-2-local-implementation-progress--2026-11-07) and the [next-source access proposal](docs/PHASE2_ACCESS_PROPOSAL.md).

## Architecture

```mermaid
flowchart TD
    A[Jira project page / React Custom UI] -->|Forge bridge invoke| B[Forge resolver]
    B --> C[Input and project-access validation]
    C --> D[Jira release collector]
    D -->|api.asUser| E[Jira REST API v3]
    E --> F[Permission-filtered versions, epics, issues]
    F --> A
```

The pure blocker rule runs over the current merged Jira context in the UI without another request. Other context sources, storage, additional rules, scoring, drift, Rovo, MCP, and audited writes are not implemented.

## Local setup

Use Node.js 24.22.1+ on the 24.x line with npm for this project. Forge CLI 15.0.0 is installed locally, and Node.js 24.22.2 is available through nvm. Run `nvm use 24` before activating `.venv`. See the [current Forge Node.js requirements](https://developer.atlassian.com/platform/forge/getting-started/) for other supported CLI runtimes.

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source .venv/bin/activate
npm ci
npm run check
```

`.venv` is the environment for any Python packages. This Forge app uses npm packages local to this directory; no Python packages are required. Dependency installation was run with `.venv` activated. Do not install application packages globally.

```sh
npm run dev
```

The local Vite server can serve the UI, but Forge bridge resolvers need an installed app in Jira. Opening Vite directly does not provide a live Jira session. Frontend tests use explicit fixtures; the runtime does not fall back to invented demo data.

## Configuration and installation

Phase 1 requires no application secrets or `.env` values. Authentication belongs in the Forge CLI. Never put an API token in frontend code, `VITE_*` variables, a committed file, or this chat.

The manifest contains ContextGuard's registered app ID, `ec18e41f-f0a3-47ca-82c7-2c149df539f0`, in the **ContextGuard Development** Developer Space. Registration is complete; do not repeat it for this app. ContextGuard has its own local Git repository on `main`; ignore rules exclude `.venv`, dependencies, secrets, caches, and build output. No changes were made to the parent repository's existing work.

The selected installation target is **contextguard-dev.atlassian.net**. Forge login, registration, validation, development deployment, and the explicitly approved development installation are complete. Forge readback reports the installation as `Up-to-date`, with only `read:jira-work` requested. Follow [docs/DEVELOPMENT_SITE.md](docs/DEVELOPMENT_SITE.md) for the recorded results and remaining actual-site checks. `npm run forge:install` explicitly targets that site and the development environment.

## API and permission notes

- The Jira installation is verified at **development major 3 (Latest), Up-to-date**, after the approved upgrade. Target metadata contains exactly `read:jira-work` and `read:page:confluence`, with Jira required and Confluence optional. The separately approved Confluence connection and exact two-scope confirmation succeeded; installation metadata lists Jira (Required), Confluence. No separate user-authorization flow or live product-content read occurred.
- Jira API calls run on the backend with `api.asUser()`; issue security and app-access controls remain enforced by Jira.
- The resolver derives the project from its Forge invocation context, checks Browse Projects permission, and validates the selected version/epic belongs to that project before searching.
- IDs are strictly validated before JQL interpolation. All searches explicitly constrain the project. User-provided JQL and arbitrary URLs are not accepted.
- The enhanced [`POST /rest/api/3/search/jql`](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/) endpoint uses `nextPageToken`; project versions use offset pagination.
- The deployed search fields include `labels`, `resolution` and `description`. The **development 3.0.0 Phase 2** search additionally selects `reporter`, `issuelinks`, `parent`, `subtasks`, `fixVersions`, `comment` and `project`. The project field supports backend validation before selected-page collection. Explicit empty labels and null resolution remain distinct from unavailable/malformed fields. No completion/readiness inference uses display names. Coverage counts retrieved, deduplicated visible issues only; multi-page results are an observation window, not an atomic snapshot or project/release total. Collection times record retrieval and do not guarantee Jira index freshness.
- The local extended context inspects at most 100 items per returned list and description/comment text up to 20,000 characters, 1,000 elements and depth 24. Comment text shares a 20,000-character budget per issue. Comment coverage and unsupported/malformed fragments remain explicit. Only the first explicit ADF “Acceptance criteria” heading is inspected as a criteria source; no custom-field ID, missing-criteria risk or approval is inferred. Person evidence omits email/profile blobs.
- Description extraction makes no additional API request. Opening a reference uses normal browser access and does not verify its content or relationship. The **development 3.0.0** selected-page slice adds a separate explicit **Collect selected page** action. Its backend revalidates project/release/issue/reference evidence and derives the trusted origin from the validated Jira serverInfo `baseUrl` (since the 3.1.0 repair; `project.self` is not used); frontend site context is not authorization. Confluence requests use `api.asUser()` and only the three approved page/versions/labels routes. See [selected-page behavior, bounds and evidence states](docs/CONFLUENCE_SELECTED_PAGE.md). No decision/requirement classification or release conclusion is inferred.
- Epic types are discovered through hierarchy level 1 using the documented, currently experimental [project issue-types endpoint](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-types/). Epic selection includes the root and its immediate children in this project.
- Raw Jira error bodies, tokens, and customer content are not returned in errors or logs. Phase 1 performs no Jira writes or persistent caching.

## Tests and validation

```sh
npm run test          # Resolver, permission, pagination, and UI behavior tests
npm run typecheck
npm run lint
npm run format:check
npm run build         # Relative frontend assets -> static/frontend/build
npm run forge:lint    # Forge manifest / API scope checks; CLI setup may be required
```

Tests validate behavior using mocked Jira/Confluence transports and a mocked Forge bridge. They do not prove a deployed Forge integration. The actual-site checklist is in [docs/DEVELOPMENT_SITE.md](docs/DEVELOPMENT_SITE.md).

The 2026-11-07 Phase 2 work includes bounded Jira context/map evidence and on-demand selected Confluence page collection. Current results and any default-run instability are recorded in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md). The earlier 242-test investigation is concluded for now with its original failure unexplained; its evidence is preserved. Development **3.1.0** is deployed (3.0.0 on 2026-11-07; trusted-site repair 3.1.0 on 2026-11-11); the Jira installation upgrade is metadata-verified at **major 3 (Latest), Up-to-date**, with minor/patch not exposed by installation JSON. Apart from the single 2026-11-11 selected-page collection, new functionality remains live-unverified. No dependency or manifest change was made during the selected-page implementation. Forge's **MAJOR_VERSION_RULE was explicitly approved only for this development deployment**; its normal lint reported no issues. This does not resolve the recorded intermittent test failures or verify live behavior.

## Demo instructions

The minimal dataset already exists and was verified by the user: version **Atlas Payments v4.2** (ID `10000`), **PAY-1**, and **PAY-2**. Do not recreate it or add data for this increment. After an approved development deployment, select the existing fix version, compare context details with the same issues, and separately verify refresh. The [manual Phase 1 data guide](docs/PHASE1_MANUAL_DATA.md) records the original setup. The full multi-source demo is scheduled for later phases.

## Known limitations and roadmap

- The user has live-verified the fix-version read path and initial 2.2.0 single-page blocker happy path, including PAY-1 blocker evidence navigation and refresh success. Raw API field parity, missing-evidence behavior, multi-page retrieval, refresh failure handling, other evidence controls, and epic/error/stale-response scenarios remain unverified live. The landing-route investigation is closed as **Navigation workaround verified; root/default-home redirect unresolved**; its [support draft](docs/ATLASSIAN_SUPPORT_LANDING_REDIRECT.md) remains unsubmitted.
- Dependency advisories remain in the Atlassian SDK/tool graph after compatible fixes; counts and scope are recorded in `IMPLEMENTATION_STATUS.md`. Production readiness remains unverified.
- Deployment-issue selection and recently viewed releases are scheduled after the foundation.
- The current list includes only accessible work within the current project and the epic's immediate children; it does not recursively enumerate subtasks or cross-project epic children.
- No release verdict or confidence score is computed from this partial context.
- Selected-page Confluence collection is implemented locally; broader orchestration/context-map integration and decision semantics remain pending. Bitbucket, Teamwork Graph, storage snapshots, additional deterministic risks, decision drift, Rovo actions, MCP tools, and checklist writes remain later work.
- Third-party API availability and scopes will be verified against current documentation when their phase begins.

Authoritative product requirements: [implementation plan](docs/implementation_plan.md) and [implementation prompt](docs/codex_implementation_prompt.md). Trade-offs are recorded in [DECISIONS.md](DECISIONS.md).
