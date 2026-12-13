# ContextGuard

![ContextGuard: know what could stop a release before you ship it. The demo release scores 35 out of 100.](assets/readme-banner.png)

<p align="center">
  <img alt="Node.js: 24" src="https://img.shields.io/badge/Node.js-24-5fa04e?logo=nodedotjs&amp;logoColor=white">
  <img alt="TypeScript: 5.9" src="https://img.shields.io/badge/TypeScript-5.9-3178c6?logo=typescript&amp;logoColor=white">
  <img alt="React: 18" src="https://img.shields.io/badge/React-18-087ea4?logo=react&amp;logoColor=white">
  <img alt="Vite: 7" src="https://img.shields.io/badge/Vite-7-646cff?logo=vite&amp;logoColor=white">
  <img alt="Vitest: 5" src="https://img.shields.io/badge/Vitest-5-52802f?logo=vitest&amp;logoColor=white">
</p>

<p align="center">
  <img alt="Atlassian: Forge app" src="https://img.shields.io/badge/Atlassian-Forge%20app-0c66e4?logo=atlassian&amp;logoColor=white">
  <img alt="Jira: project page" src="https://img.shields.io/badge/Jira-project%20page-0c66e4?logo=jira&amp;logoColor=white">
  <img alt="Confluence: linked evidence" src="https://img.shields.io/badge/Confluence-linked%20evidence-0c66e4?logo=confluence&amp;logoColor=white">
  <img alt="Rovo: agent" src="https://img.shields.io/badge/Rovo-agent-0b2559">
  <img alt="Teamwork Graph: dependencies" src="https://img.shields.io/badge/Teamwork%20Graph-dependencies-0b2559">
  <img alt="MCP: read-only tool" src="https://img.shields.io/badge/MCP-read--only%20tool-0b2559?logo=modelcontextprotocol&amp;logoColor=white">
</p>

<p align="center">
  <img alt="status: in production" src="https://img.shields.io/badge/status-in%20production-2e7d32">
  <img alt="tests: 1,075 passing" src="https://img.shields.io/badge/tests-1%2C075%20passing-2e7d32">
  <img alt="score: fixed rules, no AI" src="https://img.shields.io/badge/score-fixed%20rules%2C%20no%20AI-0c66e4">
  <img alt="AI suggestions: development only" src="https://img.shields.io/badge/AI%20suggestions-development%20only-6b7280">
  <img alt="Bitbucket: not connected" src="https://img.shields.io/badge/Bitbucket-not%20connected-6b7280?logo=bitbucket&amp;logoColor=white">
</p>

ContextGuard checks whether a Jira release is ready to ship and shows the evidence behind every risk.

A release can look finished in Jira while a decision has changed, another team's work isn't done, or a requirement was never written down. ContextGuard reads the release and its linked evidence, then gives a score out of 100. It also lists what it could not check, so missing evidence never looks like a pass.

It runs on Atlassian Forge, and you can use it in two places:

- **In Jira:** a project page with the score, findings, evidence and saved snapshots.
- **In Rovo:** an agent that answers questions such as "Can we ship v4.2?" with the same score and rules.

## What it checks

Every release starts at 100 points. Fixed rules in code take points away, and the score never goes below 0. No AI model affects it.

| Finding                                                                                        | Points |
| ---------------------------------------------------------------------------------------------- | ------ |
| Unresolved release blocker: the `release-blocker` label, or a blocking link inside the release | −25    |
| A dependency outside the release that isn't done                                               | −20    |
| A linked decision or requirement page marked superseded, deprecated or rejected                | −15    |
| A linked decision or requirement page changed after work began                                 | −10    |
| Missing or very short acceptance criteria                                                      | −5     |
| A stale requirement page: not changed for 90 days, or changed after a linked issue was done    | −5     |
| Completed work that still has an unready dependency (shown, not scored again)                  | 0      |

Evidence that is missing, denied, failed or over a limit is listed as **not evaluated**.

## Features

- **Full check:** one button reads the release's Jira issues, linked Confluence pages and outside dependencies. It works with fix versions and epics.
- **Explained findings:** each one gives the reason, a next step and a link to the source. Repeated acceptance-criteria findings are grouped.
- **Dependencies:** "blocked by" work outside the release comes from Teamwork Graph. If Teamwork Graph fails, ContextGuard uses the status in Jira's issue links and says so.
- **Decision changes:** finds replaced decisions, and pages edited after work started.
- **Snapshots:** save a copy of a release's issue list, then compare it with the release later. Snapshots expire after 90 days.
- **Rovo agent:** gives the score, the top five risks, links and what was not checked. It is instructed never to say a release is safe to ship.
- **MCP tool:** offers the same read-only report to other agents, such as those built in Rovo Studio.
- **AI conflict suggestions (development only):** Claude, through Forge LLMs, can suggest conflicts between decision pages and issues. Each suggestion quotes its source and never changes the score.

## Try it

You need a Jira software project where you can create releases and issues. Confluence is needed for the full example.

1. Open the project and choose **ContextGuard** in its tabs. It may be under **More**.
2. Select **Set up demo data**, check the list and confirm. This creates one labelled, fictional release. If the project doesn't use releases, ContextGuard explains how to turn them on.
3. The demo release opens at **70 / 100**. Select **Run full check**, and the score drops to **35 / 100**.
4. In Jira, mark "[Demo] Refund receipts show the wrong currency" as done, then run the check again. The score rises to **60 / 100**.
5. In Rovo, choose the **ContextGuard** agent and ask "Can we ship ContextGuard Demo v1.0 in _your project_?" to get the same score.

Rovo is not part of Jira's Free plan. Without it, the Jira page still works.

## How it works

```mermaid
flowchart TD
    U[Jira project page] -->|Forge bridge| R[Resolvers]
    V[Rovo agent or MCP tool] -->|get-release-risk-report| P[Match project and release]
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
    R -->|on request, development only| L[Forge LLMs: conflict suggestions]
    L --> U
```

The Jira page and the agent share the same collectors, rules and scoring. Code writes the agent's report, not the model.

## Permissions and privacy

| Scope                   | Used for                                       |
| ----------------------- | ---------------------------------------------- |
| `read:jira-work`        | Projects, versions and issues                  |
| `read:page:confluence`  | Linked pages, their labels and version history |
| `read:graph:issue:jira` | Blocking dependencies through Teamwork Graph   |
| `storage:app`           | Saved snapshots                                |

Only **Set up demo data** uses these five: `write:jira-work`, `write:project-version:jira`, `read:project-version:jira`, `write:page:confluence` and `read:space:confluence`.

- **Your own access:** ContextGuard reads Jira, Confluence and Teamwork Graph as the signed-in user, so people only see what they already have access to.
- **Writing:** ContextGuard writes to Jira and Confluence only to create the demo data, after you confirm. It never edits or deletes anything there. The Rovo agent and MCP tool can only read.
- **Snapshots:** hold issue fields such as the key, summary and status. They leave out people, descriptions, comments and page content.
- **Logs:** hold fixed codes, counts, timings and Atlassian request IDs, not names or content.
- **AI suggestions:** switched off in code outside the development environment. In development, on request, they send collected page and issue text to Forge LLMs after removing the secrets, email addresses and account IDs ContextGuard recognises.

See the [privacy policy](https://github.com/Murugarajr/contextguard-support/blob/main/PRIVACY.md) for details.

## Limitations

- **Limits per check:** 100 issues, 5 Confluence pages and 10 outside dependencies. Anything over a limit is reported.
- **Confluence:** only pages linked from issue descriptions are found.
- **Bitbucket:** pull requests are not checked, so every assessment is marked as partial.
- **Teamwork Graph:** it can keep showing a dependency for a minute or more after its link is removed in Jira.
- **Rovo:** the agent works with fix versions, not epics. It may answer a follow-up from its previous reply, so start a new chat after changing something in Jira.
- **MCP:** the tool has been tested in Rovo Studio, not with outside MCP clients.

## Development

You need npm and Node.js 24.22.1 or later in the 24.x line, or 22.23.4 or later in the 22.x line. The Forge CLI is installed with the project.

```sh
npm ci
npm run check    # Lint, formatting, tests and build
npm run dev      # Serves the interface locally
```

The local server shows the interface only. Live data needs the app installed in Jira. Tests use mocked Atlassian APIs, so check important changes on a real site too.

| Folder         | Contents                                            |
| -------------- | --------------------------------------------------- |
| `src/backend`  | Resolvers, data collectors, Rovo action and storage |
| `src/frontend` | The React interface                                 |
| `src/shared`   | Scoring rules, shared types and report text         |
| `tests`        | Unit and interface tests                            |

### Deploy your own copy

No secrets or `.env` values are needed. `forge register` replaces the app ID in [manifest.yml](manifest.yml) with your own.

```sh
npx forge login
npx forge register
npm run forge:deploy
npx forge install --environment development
```

Install it for Jira first, then for Confluence. To release to production, run:

```sh
npm run build
npx forge deploy --environment production
```

`forge lint` shows one expected warning about `app.rovo`. [manifest.yml](manifest.yml) explains why.

## Documentation

- [Decisions and trade-offs](docs/DECISIONS.md)
- [Implementation status and live checks](docs/IMPLEMENTATION_STATUS.md)
- [Demo data](docs/DEMO_DATA_PLAN.md)
- [Release snapshots](docs/RELEASE_SNAPSHOTS.md)
- [Rovo agent](docs/PHASE5_ROVO_ACTION_PLAN.md)
- [AI conflict suggestions](docs/PHASE4_SEMANTIC_CLAIMS_PLAN.md)
