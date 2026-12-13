# ContextGuard

ContextGuard helps engineering and delivery teams answer: **Can we release safely, and has anything changed since we agreed to build it?** Work status alone misses changed decisions, unready dependencies and missing evidence. ContextGuard reads a Jira release and its linked evidence, then gives an explained confidence score with a link behind every finding.

It is an Atlassian Forge app with two ways in:

- **A Jira project page** with the score, findings, evidence, snapshots and an optional AI panel.
- **A Rovo agent** that answers "Can we ship Atlas Payments v4.2?" with the same score and rules.

## Current status

Development version **7.6.0** is installed on one development site, and **6.8.0** on another, both for Jira and Confluence. Production **2.3.0** has the code of development 7.3.0, so it doesn't yet have **Run full check**, grouped findings, the Jira backup for dependencies or the MCP tool. It is installed on a clean site and on one development site. Its panel, demo data and Rovo agent passed live checks. There is no Marketplace listing. The live checks behind each feature are in [IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

## What it checks

Every release starts at 100 points. Deductions are fixed in code, itemised, and limited to a score of 0 to 100. No AI model affects the score.

| Finding                                                                                        | Points |
| ---------------------------------------------------------------------------------------------- | ------ |
| Unresolved release blocker: the `release-blocker` label, or a blocking link inside the release | −25    |
| A dependency outside the release that isn't done                                               | −20    |
| A linked decision or requirement page marked superseded, deprecated or rejected                | −15    |
| A linked decision or requirement page changed after work began                                 | −10    |
| Missing or very short acceptance criteria                                                      | −5     |
| A stale requirement page: not changed for 90 days, or changed after a linked issue was done    | −5     |
| Completed work that still has an unready dependency (shown, not scored again)                  | 0      |

Evidence that is missing, denied, failed or over a limit is listed as **not evaluated**. It never counts as a pass.

## Features

- **Release selection:** fix versions and epics in the current Jira project.
- **Confluence evidence:** collects up to 5 pages linked from the release's issue descriptions, with their version history.
- **Dependencies:** finds "blocked by" issues outside the release through Teamwork Graph, up to 10. A failed query is retried once. If it still fails, ContextGuard uses the status in Jira's own issue links and says so.
- **Decision drift:** finds superseded decisions and pages changed after work started, using fixed rules. It does not compare meaning.
- **AI claim candidates (development only, hidden elsewhere):** after Confluence pages are collected, and on request, Claude Haiku 5.5 through Forge LLMs extracts decisions and requirements from the collected pages and flags possible conflicts with linked issues. Each candidate must quote its source word for word, is labelled as AI-generated, and never changes the score.
- **Release snapshots:** save, view, compare and delete copies of a release's issue list. They expire after 90 days.
- **Rovo agent:** reports the score, the top five risks, links and what was not checked. It asks when the project or release is unclear, and never says a release is safe to ship.
- **MCP tool:** offers the same read-only report to other agents. Tested in Rovo Studio only, not from an outside MCP client.

**Not built:** Bitbucket pull-request checks, and changes to your own work in Jira or Confluence, such as creating a checklist.

## Architecture

```mermaid
flowchart TD
    U[Jira project page] -->|Forge bridge| R[Resolvers]
    V[Rovo agent] -->|get-release-risk-report| P[Match project and release]
    R --> C[Collectors, as the signed-in user]
    P --> C
    C --> J[Jira REST API]
    C --> F[Confluence REST API]
    C --> T[Teamwork Graph API]
    C --> X[Release context]
    X --> E[Fixed risk and drift rules, score]
    E --> U
    E --> V
    R --> K[(Forge storage: snapshots)]
    R -->|on request, development only| L[Forge LLMs: claim candidates]
    L --> U
```

The panel and the agent share the collectors, rules and scoring. Code writes the agent's full reply; the agent is instructed to repeat it unchanged.

## Local setup

Use Node.js `24.22.1+` on the 24.x line (or `22.23.4+` per `engines` in [package.json](package.json)) with npm. The Forge CLI is a local development dependency; no global packages are needed.

```sh
npm ci
npm run check
npm run dev
```

The local Vite server serves the UI at `127.0.0.1`, but Forge bridge resolvers require an installed app in Jira. Opening Vite directly does not provide a live Jira session. Automated tests use explicit fixtures and mocks; the runtime never falls back to invented demo data.

## Installation

No application secrets or `.env` values are needed. Sign in with the Forge CLI, and never put an API token in the code, a committed file or chat.

```sh
npx forge login
npm run forge:deploy    # Builds and deploys to the development environment
npm run forge:install   # Installs on contextguard-dev.atlassian.net
```

[manifest.yml](manifest.yml) contains this project's registered app ID. To deploy your own copy, run `npx forge register` first, then `npx forge install` with your own site. Install for Jira, then for Confluence if you want page checks and the agent in Confluence.

In Jira, open a software project and choose **ContextGuard** in the project navigation. In Rovo, choose the **ContextGuard** agent. Rovo needs a paid Jira plan or a trial of one; the Free plan does not include it.

The demo data needs Jira's Releases feature. If a project doesn't have it, select **+** in the project's tabs, then **Releases** and **Add to navigation**.

## Permissions and privacy

The public [privacy policy](https://github.com/Murugarajr/contextguard-support/blob/main/PRIVACY.md) is in a separate repository. Update it when the app's data handling changes.

| Scope                   | Used for                                       |
| ----------------------- | ---------------------------------------------- |
| `read:jira-work`        | Projects, versions and issues                  |
| `read:page:confluence`  | Linked pages, their labels and version history |
| `read:graph:issue:jira` | Blocking dependencies through Teamwork Graph   |
| `storage:app`           | Saved snapshots                                |

The demo data button (7.0.0) needs five more: `write:jira-work`, `write:project-version:jira`, `read:project-version:jira`, `write:page:confluence` and `read:space:confluence`. They will be removed after judging.

- **The user's own access:** all Jira, Confluence and Teamwork Graph reads run as the signed-in user, so Atlassian applies that person's permissions.
- **Reads only, with one exception:** the **Set up demo data** button creates one labelled demo release, five issues, a link and an optional Confluence page. It lists them first and needs a confirmation. ContextGuard never edits or deletes anything in Jira or Confluence, and the Rovo agent cannot write.
- **Untrusted input:** project and release names from Rovo are only used for lookup, never for access decisions. Page and issue titles are cleaned before they reach the agent.
- **Snapshots:** hold issue fields only. They leave out people, descriptions, comments and page content.
- **Logs:** hold fixed codes, counts and timings, plus Atlassian's request IDs for errors.
- **AI panel:** sends text from collected pages and linked issues to Forge LLMs, after removing secrets, email addresses and account IDs it recognises. It is switched off in code outside development until Atlassian confirms data handling in writing, and is used only with synthetic data.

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

Tests validate behavior using mocked Jira/Confluence/KVS transports and a mocked Forge bridge; they do not prove live deployed behavior. See [IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md) for the live checks and remaining gaps.

## Demo

1. Open **Atlas Payments** (`PAY`), choose **ContextGuard**, and select **Atlas Payments v4.2**.
2. Use **Collect referenced Confluence pages** and **Collect dependency readiness**. The score is **70 / 100**: −25 for the blocker PAY-1 and −5 for missing acceptance criteria on PAY-2.
3. Use **Analyze decision claims**. The AI panel flags that PAY-1 pays all refunds automatically, while the linked decision **ADR-1: Refund approval policy** requires manual approval above $500.
4. In Rovo, choose **ContextGuard** and ask "Can we ship Atlas Payments v4.2?" to get the same score.

This data is on the second development site and is synthetic. The agent does not report the AI finding in step 3.

## Known limitations

- **Coverage:** up to 100 issues, 5 Confluence pages, 10 dependencies and 15 Teamwork Graph requests per check. Only pages linked from issue descriptions are found.
- **Bitbucket is not connected,** so every assessment is partial and says so.
- **Teamwork Graph errors:** Atlassian's service sometimes fails a query. In 10 live Rovo reports, 3 had an error and all 3 recovered on retry. If the retry also fails, the reply says some dependencies were not checked.
- **Removed links:** Teamwork Graph can keep showing a dependency for a minute or more after its link is removed in Jira.
- **Rovo follow-ups:** Rovo may answer a follow-up from its previous reply. Start a new chat after changing something in Jira.
- **Rovo agent:** works with fix versions, not epics.

## More documentation

- [Implementation status and live checks](docs/IMPLEMENTATION_STATUS.md)
- [Decisions and trade-offs](docs/DECISIONS.md)
- [Original product plan](docs/implementation_plan.md)
- [Rovo action plan and results](docs/PHASE5_ROVO_ACTION_PLAN.md)
- [AI claims plan](docs/PHASE4_SEMANTIC_CLAIMS_PLAN.md)
- [Release snapshots](docs/RELEASE_SNAPSHOTS.md)
