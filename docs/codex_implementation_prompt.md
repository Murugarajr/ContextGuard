# Codex Implementation Prompt — ContextGuard

You are an expert full-stack Atlassian Forge developer. Implement **ContextGuard: Release & Decision Confidence Agent** for the Atlassian Codegeist 2026 hackathon.

Follow `implementation_plan.md` as the authoritative product and technical specification. Build a production-quality, demo-ready Forge app. Do not invent features that conflict with the plan. When the plan is ambiguous, choose the simplest implementation that supports the MVP and explain the decision in a short `DECISIONS.md` entry.

## Product goal

ContextGuard helps engineering teams answer:

> “Can we release this safely, and has anything changed since we agreed to build it?”

It connects release context from Jira, Confluence, Bitbucket, and the Atlassian Teamwork Graph, detects delivery risks and decision drift, explains them with evidence, and recommends concrete actions.

The MVP must deliver:

1. A Jira project page or release panel built with Forge Custom UI.
2. Release selection by Jira fix version, release epic, or deployment issue.
3. Context collection from Jira, Confluence, Bitbucket, and Teamwork Graph.
4. A normalised `ReleaseContext` data model.
5. Five deterministic risk rules.
6. Decision-drift detection.
7. A transparent release confidence score.
8. Evidence-linked risk cards and a decision-drift panel.
9. A Rovo agent with read and write actions.
10. Three read-only MCP tools.
11. One safe write action: create a pre-release checklist.
12. A polished demo dataset and submission-ready UI.

## Non-negotiable principles

1. **Deterministic first, AI second.**  
   Use TypeScript rules and structured data to determine risks. Use the LLM only for:
   - Extracting structured decision claims.
   - Semantic candidate matching.
   - Verifying candidate matches.
   - Explaining already-detected findings.
   - Answering user questions through the Rovo agent.

2. **Evidence-bound output.**  
   Every risk, recommendation, and Rovo response must cite evidence such as Jira issue keys, Confluence page titles and versions, Bitbucket PR numbers, owners, timestamps, or Teamwork Graph relationships.

3. **No hallucinated facts.**  
   Never invent blockers, owners, approvals, dates, decisions, test results, dependencies, or release statuses. If evidence is missing, explicitly say what is missing.

4. **Permission-aware by default.**  
   Use `api.asUser()` wherever appropriate. Validate access to a release before returning context. Validate write permissions before creating issues, comments, pages, or checklists.

5. **Actionable findings.**  
   Every risk finding must include:
   - Severity.
   - Title.
   - Explanation.
   - Evidence links.
   - Affected objects.
   - Recommended next action.
   - Score impact.

6. **Narrow scope.**  
   Do not build a generic AI project-management assistant. Focus exclusively on release readiness and decision drift.

## Technical stack

Use:

- Atlassian Forge.
- Forge Custom UI.
- React 18+ with TypeScript.
- Node.js/TypeScript backend resolvers.
- `@forge/api` for Atlassian API calls.
- Jira REST API v3.
- Confluence REST API v2.
- Bitbucket REST API.
- Atlassian Teamwork Graph API.
- Forge Rovo agent module.
- Forge `rovo:action` module.
- Forge `rovo:mcp` module.
- Forge Storage.
- Vitest or Jest for tests.
- Git and GitHub.

Use the current Atlassian Forge documentation for exact module names, manifest syntax, OAuth scopes, API endpoints, and Teamwork Graph query syntax. Do not hard-code deprecated APIs or guessed scopes.

## Repository structure

Create this structure:

```text
contextguard/
├── manifest.yml
├── package.json
├── tsconfig.json
├── README.md
├── DECISIONS.md
├── .env.example
├── src/
│   ├── frontend/
│   │   ├── index.tsx
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── ReleaseSelector.tsx
│   │   │   ├── ConfidenceHeader.tsx
│   │   │   ├── RiskCard.tsx
│   │   │   ├── ContextMap.tsx
│   │   │   ├── DecisionDriftPanel.tsx
│   │   │   ├── EvidenceLink.tsx
│   │   │   ├── ActionBar.tsx
│   │   │   └── EmptyState.tsx
│   │   ├── hooks/
│   │   │   ├── useReleaseContext.ts
│   │   │   ├── useRiskReport.ts
│   │   │   └── useRovoChat.ts
│   │   └── styles/
│   │       └── global.css
│   ├── backend/
│   │   ├── resolvers/
│   │   │   ├── context.resolver.ts
│   │   │   ├── risk.resolver.ts
│   │   │   ├── drift.resolver.ts
│   │   │   ├── actions.resolver.ts
│   │   │   └── mcp.resolver.ts
│   │   ├── collectors/
│   │   │   ├── jira.collector.ts
│   │   │   ├── confluence.collector.ts
│   │   │   ├── bitbucket.collector.ts
│   │   │   └── teamworkGraph.collector.ts
│   │   ├── risk/
│   │   │   ├── rules/
│   │   │   │   ├── openBlockers.ts
│   │   │   │   ├── missingAcceptanceCriteria.ts
│   │   │   │   ├── unreviewedPullRequests.ts
│   │   │   │   ├── dependencyReadiness.ts
│   │   │   │   └── staleRequirements.ts
│   │   │   ├── engine.ts
│   │   │   └── scoring.ts
│   │   ├── drift/
│   │   │   ├── claimExtractor.ts
│   │   │   ├── versionComparator.ts
│   │   │   ├── semanticMatcher.ts
│   │   │   └── driftEngine.ts
│   │   ├── ai/
│   │   │   ├── llmClient.ts
│   │   │   ├── prompts.ts
│   │   │   └── schemas.ts
│   │   ├── storage/
│   │   │   ├── releaseSnapshot.ts
│   │   │   ├── auditLog.ts
│   │   │   └── userPreferences.ts
│   │   ├── permissions/
│   │   │   └── accessControl.ts
│   │   └── utils/
│   │       ├── logger.ts
│   │       ├── errors.ts
│   │       └── validation.ts
│   ├── shared/
│   │   ├── types/
│   │   │   ├── release.ts
│   │   │   ├── risk.ts
│   │   │   ├── decision.ts
│   │   │   └── evidence.ts
│   │   └── constants.ts
│   └── index.ts
├── prompts/
│   └── contextguard-agent.md
├── static/
│   ├── frontend/
│   └── icons/
└── tests/
    ├── risk/
    ├── drift/
    ├── resolvers/
    └── fixtures/
```

## Implementation phases

Work in this order. Complete and verify each phase before moving to the next.

### Phase 1 — Forge foundation

1. Initialise a Forge app named `contextguard`.
2. Configure TypeScript, ESLint, Prettier, package scripts, and Git.
3. Create a minimal Forge Custom UI Jira project page.
4. Configure the Forge manifest with:
   - Jira project page module.
   - Frontend resource.
   - Backend resolver functions.
   - Required permissions.
5. Implement a basic release selector.
6. Fetch and display Jira issues for a selected fix version or release epic.
7. Add loading, empty, error, and permission-denied states.
8. Deploy and install the app to an Atlassian development site.
9. Verify the panel renders and can call a backend resolver.

Acceptance criteria:

- `forge deploy` succeeds.
- The Jira panel loads.
- The user can select a release.
- Jira issues for that release are displayed.
- No secrets are exposed to the frontend.

### Phase 2 — Context collection

1. Implement `jira.collector.ts`.
2. Implement `confluence.collector.ts`.
3. Implement `bitbucket.collector.ts`.
4. Implement `teamworkGraph.collector.ts`.
5. Create shared TypeScript types for:
   - `ReleaseContext`
   - `JiraIssue`
   - `DecisionRecord`
   - `DecisionClaim`
   - `PullRequest`
   - `Dependency`
   - `Person`
   - `Team`
   - `EvidenceLink`
   - `RiskFinding`
6. Normalise all collected data into `ReleaseContext`.
7. Cache a release snapshot in Forge Storage.
8. Display a simple context map with issues, decisions, PRs, dependencies, owners, and teams.

Acceptance criteria:

- A release context can be assembled from all available sources.
- Missing sources degrade gracefully.
- The UI shows source freshness and last-refreshed time.
- The context snapshot is persisted.
- The UI clearly distinguishes evidence-backed data from unavailable data.

### Phase 3 — Risk engine

Implement these five MVP rules:

1. **Open release blockers**  
   Detect unresolved issues labelled `release-blocker` or linked as blockers.

2. **Missing acceptance criteria**  
   Detect release issues with missing or very short acceptance criteria.

3. **Unreviewed pull requests**  
   Detect open PRs with no reviewers or no approvals.

4. **Dependency not ready**  
   Detect incomplete linked dependencies, services, teams, or external work.

5. **Stale requirements**  
   Detect requirement or decision pages modified after implementation began, or not reviewed recently.

Requirements:

- Put each rule in its own file.
- Make rules pure and testable.
- Return structured `RiskFinding` objects.
- Attach evidence links to every finding.
- Calculate a transparent confidence score.
- Show both the final score and itemised deductions.

Suggested scoring:

```text
Base score: 100

Critical blocker: -25
Dependency not ready: -20
Decision drift: -20
High-risk unreviewed PR: -10
Missing test evidence: -10
Incident follow-up incomplete: -10
Missing owner: -5
Missing acceptance criteria: -5
Stale requirement: -5
Inactive owner: -5
```

Clamp the final score between 0 and 100.

Acceptance criteria:

- Risk findings are generated deterministically.
- Each finding includes evidence.
- The confidence score is explainable.
- The UI displays severity, explanation, evidence, affected objects, and recommended action.
- Unit tests cover every rule and the scoring function.

### Phase 4 — Decision-drift engine

Implement the drift pipeline:

```text
Confluence decision/requirement pages
→ Extract structured claims
→ Compare page versions
→ Identify changed, removed, or contradictory claims
→ Match claims to Jira issues and PRs
→ Verify candidate matches
→ Create drift finding
→ Recommend action
```

Requirements:

1. Use an LLM to extract claims into a strict JSON schema.
2. Validate all LLM output before storage.
3. Store claim metadata:
   - Subject.
   - Predicate.
   - Object.
   - Constraint.
   - Source page ID.
   - Source version.
   - Confidence.
   - Extraction timestamp.
4. Compare previous and current page versions.
5. Detect:
   - Added claims.
   - Removed claims.
   - Changed claims.
   - Contradictions.
6. Match claims to Jira issues and PRs using:
   - Direct links.
   - Issue keys.
   - Labels.
   - Components.
   - Repository names.
   - Embedding similarity.
   - LLM verification for candidate matches.
7. Generate a drift finding only when the match confidence is sufficient.
8. Include previous decision, current decision, affected work, evidence, and recommended action.

Example expected output:

```text
Decision drift detected: Refund processing approach changed.

Previous decision:
Refunds under £50 must be processed asynchronously.

Current decision:
Refunds under £50 must be processed synchronously.

Affected work:
- PAY-104: Implement async refund queue
- PAY-118: Add webhook retry handling
- PR #490: Async refund processor

Recommended action:
Confirm the intended approach with Priya, then update the affected tickets or reopen the decision.
```

Acceptance criteria:

- A changed Confluence decision produces a drift finding.
- The affected Jira issues and PRs are linked.
- Low-confidence matches are not presented as facts.
- The drift engine is unit-tested.
- The UI clearly shows old versus current decision state.

### Phase 5 — Rovo agent

Create a Rovo agent named **ContextGuard**.

The agent must:

- Identify the release being discussed.
- Call the appropriate read-only action before answering.
- Answer only from returned evidence.
- Cite issue keys, page titles, PR numbers, people, and timestamps.
- Separate facts from recommendations.
- Recommend one concrete next action per risk.
- Refuse to invent missing information.

Create `prompts/contextguard-agent.md` with this behaviour:

```md
You are ContextGuard, a release and decision-confidence assistant for software delivery teams.

Your job is to help a delivery lead decide whether a release is safe to ship.

Always:
1. Identify the release the user is asking about.
2. Call the appropriate read-only action before answering.
3. Base every claim on returned evidence.
4. Cite issue keys, page titles, PR numbers, people, and timestamps.
5. Separate facts from recommendations.
6. Explain risk in both engineering and business terms.
7. Recommend one concrete next action per risk.
8. Never invent blockers, decisions, owners, dates, test results, or approvals.

If evidence is missing, say exactly what is missing and how to obtain it.

Use this response structure:
1. Release readiness verdict
2. Critical risks
3. Medium risks
4. Decision drift
5. Recommended next actions
6. Evidence links
```

Implement these Rovo actions:

| Action | Type | Input | Output |
|---|---|---|---|
| `get-release-context` | Read | `releaseId` | Issues, pages, PRs, owners, dependencies, graph relationships |
| `get-release-risk-report` | Read | `releaseId` | Findings, confidence score, evidence |
| `get-decision-drift` | Read | `releaseId` | Changed decisions and affected implementation |
| `create-release-checklist` | Write | `releaseId`, `findingIds` | Created checklist tasks |
| `post-release-brief` | Write | `releaseId`, `format` | Confluence page or Jira comment |

Acceptance criteria:

- The Rovo agent appears in the development site.
- It can answer: “Can we ship this release?”
- It returns evidence-linked answers.
- It does not hallucinate facts.
- It can create a checklist only when explicitly requested.
- Write actions are permission-checked and audited.

### Phase 6 — MCP tools

Expose these read-only tools through `rovo:mcp`:

| Tool | Purpose |
|---|---|
| `get_release_context` | Return release issues, pages, PRs, owners, dependencies, and graph relationships |
| `get_release_risk_report` | Return ranked risks, confidence score, and evidence |
| `get_decision_drift` | Return decision changes and affected implementation |

Requirements:

- Reuse the same Forge action implementations where possible.
- Define clear tool names, descriptions, inputs, and outputs.
- Enforce permissions inside each tool.
- Return structured JSON.
- Handle missing data safely.
- Do not expose write tools until permission handling and audit logging are complete.

Acceptance criteria:

- The three MCP tools are available to compatible agents.
- Each tool returns valid structured output.
- Permission failures return clear, safe errors.
- Tool responses include evidence references.

### Phase 7 — Frontend polish

Implement:

- Confidence header with score, status, verdict, and refresh time.
- Risk cards with severity, evidence, affected objects, and action.
- Decision-drift panel.
- Context map.
- Action bar.
- Empty states.
- Loading states.
- Error states.
- Permission-denied states.
- Refresh action.
- “Ask ContextGuard” action that opens the Rovo chat sidebar where supported.

Use clear, concise product copy. Avoid technical jargon in user-facing explanations.

Example header:

```text
Release confidence: 68 / 100
Status: At risk

ContextGuard found 2 critical risks, 2 medium risks, and 1 decision conflict.
```

Acceptance criteria:

- The UI is clean and readable.
- All major states are handled.
- Evidence links are visible and clickable where possible.
- The user can understand the release verdict without reading documentation.

### Phase 8 — Testing and quality

Implement tests for:

- Every risk rule.
- Confidence scoring.
- Claim extraction validation.
- Claim comparison.
- Drift classification.
- Semantic-match filtering.
- Evidence-link generation.
- Permission checks.
- Resolver error handling.

Create fixture-based tests for:

- Clean release.
- Release with blocker.
- Release with decision drift.
- Release with missing dependency.
- Release with no linked PRs.
- Release with incomplete acceptance criteria.
- Release with missing owner.
- Release with prior incident follow-up.

Also add:

- Input validation.
- Typed errors.
- Structured logging without sensitive data.
- Retry/backoff where appropriate.
- Graceful degradation when a source is unavailable.

Acceptance criteria:

- `npm run test` passes.
- TypeScript compilation passes.
- Forge lint passes.
- No console errors in normal use.
- No secrets in logs, frontend bundle, or repository.

## Demo dataset

Create a realistic seeded demo release:

**Release:** Atlas Payments v4.2  
**Target date:** Friday  
**Team:** Payments Platform  
**Related teams:** Fraud, Mobile, Customer Support

Include deliberate issues:

- One completed feature with clean PRs and tests.
- One feature with a changed Confluence decision but stale implementation tickets.
- One dependency owned by another team that is not ready.
- One high-risk PR with no review.
- One issue with no acceptance criteria.
- One prior incident whose follow-up action is closed.
- One owner who has not been active recently.
- One requirement page with a recent edit.
- One goal linked to the release.

Example entities:

| Item | Type | State | Purpose |
|---|---|---|---|
| Atlas Payments v4.2 | Release | In progress | Main demo release |
| Instant refunds | Epic | In progress | Contains decision drift |
| Refund Policy v3 | Confluence decision | Recently edited | Triggers drift detection |
| PAY-101 | Jira issue | Done | Clean completed work |
| PAY-104 | Jira issue | In progress | Contradicts updated decision |
| PAY-118 | Jira issue | In review | Linked to stale implementation |
| PR #482 | Pull request | Merged | Clean evidence |
| PR #490 | Pull request | Open, no review | Triggers review risk |
| Fraud service v2.1 | Dependency | Not deployed | Critical blocker |
| INC-223 | Incident | Resolved | Shows closed follow-up |
| Mobile checkout readiness | Goal | At risk | Adds business context |

## Documentation requirements

Create or update:

### `README.md`

Include:

- Product overview.
- Problem statement.
- Key features.
- Architecture diagram.
- Installation instructions.
- Configuration instructions.
- Demo instructions.
- API and permission notes.
- Testing instructions.
- Known limitations.
- Roadmap.

### `DECISIONS.md`

For every important ambiguity or trade-off, add:

```md
## YYYY-MM-DD — Decision title

**Context:** Why the decision was needed.

**Decision:** What was chosen.

**Reason:** Why it was chosen.

**Alternatives considered:** Other options.

**Consequences:** Trade-offs and future work.
```

### `SUBMISSION.md`

Include:

- What the app does.
- Who it is for.
- How it uses Forge.
- How it uses Rovo.
- How it uses MCP.
- How it uses Teamwork Graph.
- What is implemented in the MVP.
- What is roadmap.
- Demo instructions.
- Judge evaluation notes.

## Working style

1. Read `implementation_plan.md` before making changes.
2. Work phase by phase.
3. After each phase, provide:
   - Files created or changed.
   - What was implemented.
   - How to test it.
   - Known gaps.
   - Next recommended step.
4. Prefer small, reviewable commits.
5. Use meaningful commit messages.
6. Do not create placeholder code without clearly marking it as `TODO`.
7. Do not claim a feature works unless it is implemented and testable.
8. If an Atlassian API, scope, module, or Teamwork Graph capability is unavailable, implement a clean fallback and document the limitation.
9. Never commit secrets, API keys, tokens, or customer data.
10. Keep the MVP deployable at all times.

## Definition of done

The implementation is complete when:

- The Forge app deploys and installs successfully.
- The Jira panel loads and works.
- Context is collected from Jira, Confluence, Bitbucket, and Teamwork Graph where available.
- Risk rules generate evidence-backed findings.
- Decision drift is detected and displayed.
- The confidence score is transparent.
- The Rovo agent answers release-readiness questions with citations.
- The Rovo agent can create a pre-release checklist.
- Three MCP read tools work.
- Permissions are enforced.
- Tests pass.
- Documentation is complete.
- The demo dataset clearly demonstrates the product value.
- The app is ready for a Codegeist submission video.

Begin by reading `implementation_plan.md`, then create a phase-by-phase implementation checklist in `IMPLEMENTATION_STATUS.md`. After that, start with Phase 1 and continue until the MVP is complete.
