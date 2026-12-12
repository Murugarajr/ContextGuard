# ContextGuard

ContextGuard helps engineering and delivery teams answer: **Can we release safely, and has anything changed since we agreed to build it?** Work status alone misses changing decisions, dependencies, and missing evidence. ContextGuard connects release evidence into an explainable, evidence-bound release-confidence view for Jira.

## Current status

- **Deployed development build (`4.4.0`, installed on `contextguard-dev.atlassian.net`):** Forge major `4` (`Up-to-date`), Jira Required / Confluence Optional, scopes `read:jira-work`, `read:page:confluence`, and `storage:app`. Live checks through `4.4.0` covered the fix-version happy path, PAY-1 label blocker & description reference rendering, single-page Confluence collection (`PAY-1 → 229702`), and Forge KVS release snapshots & comparisons (including a 100-issue scale test under Jira's post-migration warning; see [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [docs/RELEASE_SNAPSHOTS.md](docs/RELEASE_SNAPSHOTS.md)).
- **Current local increment (on top of `4.4.0`, not yet deployed or live-verified):** Phase 3 deterministic Jira risk engine—linked-blocker evaluation, missing/short acceptance criteria rule, multi-rule `RiskFinding` orchestration, clamped `0–100` confidence scoring with itemised deductions, and `ConfidenceHeader` / `RiskCard` UI integration—verified locally with mocked unit and UI tests.

## Implemented vs. planned features

### Implemented

- **Phase 1 — Forge foundation:**
  - Forge Custom UI Jira project page (`jira:projectPage`, React 18 + TypeScript).
  - Project-scoped fix-version (offset pagination) and epic (`hierarchyLevel === 1`, cursor pagination) release selector.
  - Paginated release issue table showing issue key, summary, status, and owner, with Jira issue navigation and loading, empty, error, permission-denied, and refresh states.
  - Invoking-user Jira REST API v3 reads (`api.asUser()`), Forge-context project derivation, `BROWSE_PROJECTS` permission checks, release-project membership validation, numeric ID validation, and safe errors.
- **Phase 2 — Context collection & persistence (Jira, on-demand Confluence, and Forge KVS snapshots):**
  - **Extended Jira context:** labels, resolution, reporter, assignee, participants, explicit issue links (preserving direction/type), parent/subtasks, fix versions, bounded plain description text, explicit `"Acceptance criteria"` ADF heading extraction, and bounded comment previews with explicit `available`, `partial`, and `unavailable` states.
  - **Jira description references:** extracts supported same-site Confluence page hyperlinks (`link` marks and `inlineCard` nodes; bounds: 1,000 elements, depth 24, 200 occurrences) with literal `references` provenance and unverified-target disclaimers.
  - **On-demand selected Confluence page (`getConfluencePage`):** revalidates project/release/issue/reference and trusted Jira site origin (`GET /rest/api/3/serverInfo`), inspects runtime installation contexts, and fetches page ADF text, labels, and version history via `api.asUser().requestConfluence`.
  - **Shared `ReleaseContext` & grouped `ContextMap`:** normalizes collected Jira data into `ReleaseContext` and renders a grouped context map (Confluence remains `not-requested` at the release-wide grouped view; Bitbucket and Teamwork Graph are explicitly marked unavailable).
  - **Forge KVS release snapshots (`@forge/kvs`, `storage:app`):** explicit `Save snapshot`, `Show saved snapshots`, `View` (with fail-closed paginated ID-only visibility checks), `Compare with current`, `Compare with another snapshot`, `Delete`, and storage-expiry validation (`confirmed` / `missing` / `mismatch`). Snapshots expire after 90 days (max 10 per release, 100 issues, 200 KiB) and never store personal data, descriptions, comments, or Confluence content.
- **Phase 3 — Deterministic Jira risk engine (implemented locally; undeployed):**
  - **Open release blockers (`src/shared/risk/openBlockers.ts`):** detects issues with exact `release-blocker` label and explicitly `null` Jira resolution (`-25`), plus `evaluateOpenBlockersDetailed` for explicit `is blocked by` (inward) and `blocks` (outward) links when blocking targets are present in collected release issues (`-25`). External, missing-status, missing-resolution, unavailable, or partial link evidence stays `not-evaluated`.
  - **Missing/short acceptance criteria (`src/shared/risk/missingAcceptanceCriteria.ts`):** evaluates `jiraContext.acceptanceCriteria` (`-5` when absent from description, empty, placeholder text, or `< 20` normalized characters); unavailable/malformed/partial descriptions stay `not-evaluated`.
  - **Multi-rule engine & confidence scoring (`src/shared/risk/engine.ts`, `src/shared/risk/scoring.ts`):** runs active rules over `ReleaseContext` using `RiskFinding`, calculates `100 - totalDeductions` clamped to `0–100` with itemised deductions, and separates confirmed findings, not-evaluated items, and unavailable sources in [ConfidenceHeader.tsx](src/frontend/components/ConfidenceHeader.tsx), [RiskCard.tsx](src/frontend/components/RiskCard.tsx), and [BlockerFindings.tsx](src/frontend/components/BlockerFindings.tsx).

### Planned / not implemented

- **Phase 2 remaining collectors & orchestration:**
  - Release-wide Confluence page aggregation (`ReleaseContext.sources.confluence`) and decision/requirement classification.
  - **Bitbucket** integration (`bitbucket.collector.ts`) — not implemented; requires separate workspace/repository authentication and transport design (see [docs/PHASE2_ACCESS_PROPOSAL.md](docs/PHASE2_ACCESS_PROPOSAL.md)).
  - **Teamwork Graph** integration (`teamworkGraph.collector.ts`) — not implemented; requires separate scope and tenant availability verification.
  - Deployment-issue release selection and recently viewed releases.
- **Phase 3 remaining rules:** `unreviewedPullRequests`, `dependencyReadiness`, and `staleRequirements` (dependent on Bitbucket, Teamwork Graph, and release-wide Confluence context), plus live verification on `contextguard-dev.atlassian.net`.
- **Phase 4:** Deterministic decision drift is implemented and live-verified (development `5.8.0`). The opt-in semantic claim foundation (`src/shared/semantic/`, `src/backend/ai/`, `SemanticClaimCandidates`) is deployed to `development` as `6.0.0` using Atlassian-hosted Forge LLMs (`claude-haiku-5-5`). It is **development-only** (synthetic test data) until Atlassian confirms data handling in writing, and live verification is pending (see [docs/PHASE4_SEMANTIC_CLAIMS_PLAN.md](docs/PHASE4_SEMANTIC_CLAIMS_PLAN.md)).
- **Phase 5:** Rovo agent (`rovo:agent`), Rovo actions (`rovo:action`), safe pre-release checklist writes, and audit log.
- **Phase 6:** Read-only MCP tools (`rovo:mcp`).
- **Phases 7–8:** Remaining UI polish (`DecisionDriftPanel`, `ActionBar`, Rovo chat entry) and final hackathon demo/submission artifacts.

## Architecture

```mermaid
flowchart TD
    A[Jira project page / React Custom UI] -->|Forge bridge invoke| B[Forge resolvers]
    B --> C[Input, project & release-scope validation]
    C --> D[Jira collector / On-demand Confluence collector]
    C --> G[ReleaseSnapshotService]
    D -->|api.asUser| E[Jira REST API v3 & Confluence REST API v2]
    G -->|@forge/kvs| H[Forge Key-Value Storage]
    E --> F[Normalized ReleaseContext & Snapshots]
    F --> I[Phase 3 pure deterministic risk engine & scoring]
    I --> A
```

The Phase 3 risk engine runs purely and deterministically in TypeScript (`src/shared/risk/`) over collected `ReleaseContext` without additional API calls, LLM inference, or unverified heuristics.

## Local setup

Use Node.js `24.22.1+` on the 24.x line (or `22.23.4+` per `engines` in [package.json](package.json)) with npm. Forge CLI `15.0.0` is installed locally, and Node.js `24.22.2` is available through nvm. Run `nvm use 24` before activating `.venv` if using nvm.

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source .venv/bin/activate
npm ci
npm run check
```

`.venv` is the local Python environment if Python tooling is used; this Forge app uses npm packages local to this directory and requires no Python packages. Do not install application packages globally.

```sh
npm run dev
```

The local Vite server serves the UI at `127.0.0.1`, but Forge bridge resolvers require an installed app in Jira. Opening Vite directly does not provide a live Jira session. Automated tests use explicit fixtures and mocks; the runtime never falls back to invented demo data.

## Configuration and installation

No application secrets or `.env` values are required. Authentication belongs in the Forge CLI. Never put an API token in frontend code, `VITE_*` variables, a committed file, or chat.

[manifest.yml](manifest.yml) declares ContextGuard's registered app ID (`ec18e41f-f0a3-47ca-82c7-2c149df539f0`) in the **ContextGuard Development** Developer Space. Registration is complete; do not repeat it for this app. ContextGuard has its own local Git repository on `main`.

The development installation target is **contextguard-dev.atlassian.net** (`development` environment). Current Forge installation metadata verifies **Jira (Required), Confluence**, **major 4 (Latest), Up-to-date**. `npm run forge:deploy` builds and deploys to `development`, and `npm run forge:install` targets `contextguard-dev.atlassian.net` (`development`). See [docs/DEVELOPMENT_SITE.md](docs/DEVELOPMENT_SITE.md) and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for deployment/installation receipts and live verification boundaries.

## API and permission notes

- **Manifest scopes:** `read:jira-work`, `read:page:confluence`, and `storage:app` (`jira.required: true`, `confluence.required: false`).
- **Invoking-user access:** Jira and Confluence API calls run on the backend via `api.asUser()`; Jira/Confluence permissions and issue security remain enforced by Atlassian.
- **Validation & boundaries:** The resolver derives the project from Forge's backend invocation context, checks Browse Projects permission, validates that the selected version/epic belongs to the project, validates numeric IDs before JQL interpolation, and rejects arbitrary URLs or user-provided JQL.
- **Jira search & bounds:** Uses `POST /rest/api/3/search/jql` (`nextPageToken`) and offset pagination for versions; inspects at most 100 items per returned list, 20,000 characters, 1,000 ADF elements, and depth 24 (comment text shares a 20,000-character budget per issue). Only the first explicit ADF `"Acceptance criteria"` heading is inspected; custom fields are not queried.
- **Confluence selected-page bounds:** `getConfluencePage` derives the trusted site origin from `GET /rest/api/3/serverInfo` `baseUrl`, checks runtime installation contexts, and uses only the three approved page/labels/versions GET routes (max 5 Confluence GETs per operation). See [docs/CONFLUENCE_SELECTED_PAGE.md](docs/CONFLUENCE_SELECTED_PAGE.md).
- **Snapshot privacy & bounds:** Snapshots store only non-PII Jira issue fields (ID, key, summary, status, status category, type, labels, resolution, relative `/browse/KEY` link, collection timestamp) in `@forge/kvs` with a 90-day TTL, 200 KiB value limit, and fail-closed paginated ID-only visibility checks on read/compare. See [docs/RELEASE_SNAPSHOTS.md](docs/RELEASE_SNAPSHOTS.md).
- **No Jira/Confluence writes:** ContextGuard currently performs no Jira or Confluence mutations.

## Tests and validation

```sh
npm run check         # Runs lint, format:check, test, and build sequentially
npm run lint          # ESLint (--max-warnings=0)
npm run format:check  # Prettier formatting check
npm run test          # Vitest unit and UI integration tests (mocked transports/bridge)
npm run typecheck     # TypeScript type checking (tsc --noEmit)
npm run build         # Typecheck + Vite production build -> static/frontend/build
npm run forge:lint    # Forge manifest / API scope checks (CLI auth required)
```

Tests validate behavior using mocked Jira/Confluence/KVS transports and a mocked Forge bridge; they do not prove live deployed behavior. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [docs/DEVELOPMENT_SITE.md](docs/DEVELOPMENT_SITE.md) for actual live checks and remaining open gaps.

## Demo instructions

The baseline dataset exists on `contextguard-dev.atlassian.net`: fix version **Atlas Payments v4.2** (ID `10000`), **PAY-1**, and **PAY-2** (with PAY-1 referencing Confluence page `229702`). Do not recreate or edit it unless separately approved. The [manual Phase 1 data guide](docs/PHASE1_MANUAL_DATA.md) records the original setup; the full multi-source demo is scheduled for later phases.

## Known limitations and roadmap

- **Live verification gaps:** While `4.4.0` snapshots/comparisons, single-page Confluence collection (`PAY-1 → 229702`), and Phase 1 fix-version happy paths have bounded live checks, epic retrieval, permission-denied/error branches, restricted-issue snapshot filtering, storage-expiry flag live checks, and the local Phase 3 risk-engine increment remain unverified live.
- **Context & risk scope:** Only visible issues retrieved in the current project (plus an epic's immediate children) are evaluated; cross-project children, recursive subtasks, Confluence release-wide aggregation, Bitbucket PRs, Teamwork Graph dependencies, and LLM decision drift are not yet implemented.
- **Roadmap:** Complete remaining Phase 2/3 sources and rules (Confluence aggregation + `staleRequirements`, Bitbucket + `unreviewedPullRequests`, Teamwork Graph + `dependencyReadiness`), followed by Phase 4 (decision-drift engine), Phase 5 (Rovo agent/actions + checklist write), Phase 6 (MCP tools), and Phases 7–8 (UI polish and submission readiness).

Authoritative product requirements: [implementation plan](docs/implementation_plan.md) and [implementation prompt](docs/codex_implementation_prompt.md). Trade-offs and resolutions are recorded in [DECISIONS.md](DECISIONS.md).
