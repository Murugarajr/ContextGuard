# ContextGuard

ContextGuard helps delivery leads answer: **Can we release safely, and has anything changed since we agreed to build it?** Work status alone misses changing decisions, dependencies, and missing evidence. The planned product connects those sources into an explained release-confidence report.

ContextGuard is deployed as development version **2.2.0**, used by the existing installation on **contextguard-dev.atlassian.net**. The user previously verified the PAY fix-version read path and reported 2.1.0 rendering of PAY-1/PAY-2 details, No labels, Unresolved, issue-specific evidence links, collection timestamps, status, and owners. Link navigation, raw-field parity, coverage, refresh, missing-field, and multi-page live checks remain unverified. The first label-based blocker rule is now deployed in 2.2.0 but **live-unverified**; positive findings remain **fixture-tested only**. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the actual receipt, verification boundaries, and baseline checklist.

Implemented features:

- Forge Custom UI Jira project page using React and TypeScript.
- Project-scoped fix-version and epic selector with pagination.
- Release issue table showing issue key, summary, status, and owner, with Jira navigation.
- Refresh, loading, empty, error, permission-denied, and additional-page states.
- Backend validation, invoking-user Jira requests, release-project membership checks, and safe errors.
- Expandable per-issue labels/resolution/evidence details, unavailable-field states, page coverage, and collection times (2.1.0; limited UI observations live-verified).
- Unresolved-blocker check (development 2.2.0; live-unverified): exact `release-blocker` label plus explicitly null resolution, with critical severity, evidence, collection time, and a recommended action. Unknown evidence is not evaluated. Findings cover retrieved visible issues only and provide no readiness verdict or score. Positive findings are fixture-tested only.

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

- The only app scope requested is `read:jira-work`.
- Jira API calls run on the backend with `api.asUser()`; issue security and app-access controls remain enforced by Jira.
- The resolver derives the project from its Forge invocation context, checks Browse Projects permission, and validates the selected version/epic belongs to that project before searching.
- IDs are strictly validated before JQL interpolation. All searches explicitly constrain the project. User-provided JQL and arbitrary URLs are not accepted.
- The enhanced [`POST /rest/api/3/search/jql`](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/) endpoint uses `nextPageToken`; project versions use offset pagination.
- The local increment retains the current search fields and adds `labels` and `resolution`. Explicit empty labels and null resolution are distinct from unavailable or malformed fields. No completion/readiness inference is made from display names. Coverage counts only retrieved, deduplicated issues visible to the invoking user in the selected release; it is not a project/release total. Each issue retains its collection time, and multi-page results show their collection window rather than claiming an atomic snapshot.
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

Tests validate behavior using a mocked Jira transport and mocked Forge bridge. They do not prove a deployed Forge integration. The actual-site checklist is in [docs/DEVELOPMENT_SITE.md](docs/DEVELOPMENT_SITE.md).

## Demo instructions

The minimal dataset already exists and was verified by the user: version **Atlas Payments v4.2** (ID `10000`), **PAY-1**, and **PAY-2**. Do not recreate it or add data for this increment. After an approved development deployment, select the existing fix version, compare context details with the same issues, and separately verify refresh. The [manual Phase 1 data guide](docs/PHASE1_MANUAL_DATA.md) records the original setup. The full multi-source demo is scheduled for later phases.

## Known limitations and roadmap

- The fix-version read path and the user's reported 2.1.0 context-details UI observations are live-verified. Evidence navigation, raw-field parity, coverage, refresh, and missing-field/multi-page/epic/error scenarios remain unverified. The blocker increment is deployed as development 2.2.0 but has not been live-verified; positive findings remain fixture-tested only.
- Dependency advisories remain in the Atlassian SDK/tool graph after compatible fixes; counts and scope are recorded in `IMPLEMENTATION_STATUS.md`. Production readiness remains unverified.
- Deployment-issue selection and recently viewed releases are scheduled after the foundation.
- The current list includes only accessible work within the current project and the epic's immediate children; it does not recursively enumerate subtasks or cross-project epic children.
- No release verdict or confidence score is computed from this partial context.
- Confluence, Bitbucket, Teamwork Graph, storage snapshots, deterministic risks, decision drift, Rovo actions, MCP tools, and checklist writes belong to Phases 2–8.
- Third-party API availability and scopes will be verified against current documentation when their phase begins.

Authoritative product requirements: [implementation plan](docs/implementation_plan.md) and [implementation prompt](docs/codex_implementation_prompt.md). Trade-offs are recorded in [DECISIONS.md](DECISIONS.md).
