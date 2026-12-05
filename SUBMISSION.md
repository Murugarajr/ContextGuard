# ContextGuard submission preparation

**Status:** Deployed up to development version `4.4.0` on `contextguard-dev.atlassian.net` (Forge `jira:projectPage`, `read:jira-work`, `read:page:confluence`, `storage:app`), with a local, undeployed Phase 3 deterministic risk-engine increment verified via `npm run check`. This is an active work-in-progress build—not yet a submission-ready MVP.

ContextGuard helps release managers, engineering leads, product managers, and QA leads make evidence-backed release decisions across work items, decisions, code, and dependencies.

## Capability status

| Capability          | Implementation status                                                                                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forge foundation    | Custom UI Jira project page (`jira:projectPage`), resolvers, invoking-user `api.asUser()` requests, project/release validation; deployed through `4.4.0`       |
| Release selection   | Fix version (offset pagination) and epic (`hierarchyLevel === 1`, cursor pagination); deployment-issue selection planned                                       |
| Jira context        | Labels, resolution, reporter/assignee/participants, links, parent/subtasks, fix versions, description text, explicit `"Acceptance criteria"` heading, comments |
| Confluence context  | On-demand selected page collection (`getConfluencePage`: ADF body, labels, versions) implemented and narrowly live-observed; release-wide aggregation pending  |
| Release snapshots   | Forge KVS (`@forge/kvs`) save, list, view (fail-closed paginated visibility checks), compare with current, snapshot-to-snapshot compare, delete (`4.4.0`)      |
| Risk and confidence | **Local (undeployed):** open label blockers (`-25`), linked blockers (`-25`), missing/short acceptance criteria (`-5`), clamped `0–100` score & deductions     |
| Bitbucket & Graph   | Not implemented; require separate authorized access/transport/scope design                                                                                     |
| Decision drift (AI) | Planned Phase 4; not implemented                                                                                                                               |
| Rovo agent & writes | Planned Phase 5 (agent, actions, pre-release checklist write, audit log); not implemented                                                                      |
| MCP tools           | Three read-only `rovo:mcp` tools planned Phase 6; not implemented                                                                                              |

## Current risk and confidence approach

ContextGuard uses a **deterministic-first, evidence-bound** risk model (`src/shared/risk/`):

- **Rule outputs use `RiskFinding`:** Each finding cites concrete Jira evidence links, affected objects, severity, explanation, score impact, recommended action, and collection timestamp.
- **Transparent scoring:** Starts from base `100`, subtracts explicit itemised deductions (`-25` per critical label or linked blocker, `-5` per missing/short acceptance criteria issue), and clamps the result to `0–100`.
- **No fabricated certainty:** Missing, malformed, partial, or external evidence (such as linked blockers outside retrieved release issues or uncollected descriptions) is explicitly marked `not-evaluated`, and uncollected sources (Confluence release-wide context, Bitbucket, Teamwork Graph) are separated under **Unavailable evidence**.

## Live verification and remaining submission items

- **Live verification boundaries:** Bounded live checks on `contextguard-dev.atlassian.net` verified the Phase 1 fix-version happy path, PAY-1 label blocker and reference rendering, one selected-page Confluence collection (`PAY-1 → 229702` on `3.1.0`), and Forge KVS snapshot/comparison operations (through `4.4.0`). The Phase 3 risk-engine increment is locally tested with mocked transports/bridge only and has not been deployed or live-verified. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [docs/RELEASE_SNAPSHOTS.md](docs/RELEASE_SNAPSHOTS.md).
- **Demo and submission TODOs:** Follow [docs/PHASE1_MANUAL_DATA.md](docs/PHASE1_MANUAL_DATA.md) for the existing Atlas Payments (`PAY`) setup. Completing remaining Phase 2–6 integrations (Bitbucket, Teamwork Graph, decision drift, Rovo, MCP), deploying the Phase 3+ increments, and preparing the full Atlas Payments v4.2 demo dataset, screenshots, public demo video, installation link, and judge evaluation notes remain TODO.

The authoritative MVP target and roadmap are documented in [docs/implementation_plan.md](docs/implementation_plan.md), and architectural trade-offs are recorded in [DECISIONS.md](DECISIONS.md).
