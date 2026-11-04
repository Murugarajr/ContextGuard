# ContextGuard: Release & Decision Confidence Agent  
## Detailed Implementation Plan for Atlassian Codegeist 2026

**Contest:** Codegeist 2026 — Build with context. Ship with confidence.  
**Platform:** Atlassian Forge  
**Primary category:** Software teams  
**Target bonus tracks:** Rovo agent, Atlassian MCP, Teamwork Graph, Marketplace publication  
**Deadline:** 22 December 2026, 12:00 PM PST

---

## 1. Product overview

### 1.1 One-line pitch

ContextGuard helps engineering teams make a defensible release decision by connecting requirements, decisions, work items, code changes, people, dependencies, and incidents into one explained release-confidence view.

### 1.2 Problem statement

Software teams rarely fail to release because they lack Jira tickets. They fail because critical context is fragmented:

- A requirement changed in Confluence after implementation started.
- A decision was reversed, but linked tickets and pull requests still follow the old approach.
- A dependency owned by another team is not ready.
- A high-risk pull request has not been reviewed.
- A release checklist appears complete, but an approver is unavailable.
- A previous incident revealed a risk, but its follow-up action was never completed.
- Work is technically done, but the reason for a past decision is no longer clear.

Traditional reporting tools show status. ContextGuard explains **why a release is risky**, shows the evidence, identifies affected people and work, and recommends a next action.

### 1.3 Target users

| Persona | Pain point | ContextGuard value |
|---|---|---|
| Release manager | Needs a go/no-go decision but lacks a complete view | Receives a confidence brief with blockers, evidence, and actions |
| Engineering manager | Needs to understand delivery risk across teams | Sees dependencies, ownership gaps, and decision conflicts |
| Product manager | Needs confidence that implementation matches agreed requirements | Sees requirement and decision drift |
| Tech lead | Needs to prevent late surprises | Gets early warnings about PRs, dependencies, and incomplete work |
| QA lead | Needs to know whether release evidence is complete | Sees missing test evidence and unresolved risks |
| Support / operations | Needs to understand release impact | Can ask what changed and which customers or services may be affected |

### 1.4 Core value proposition

> ContextGuard turns scattered delivery context into a defensible release decision.

It does not replace human judgement. It makes the judgement faster, better informed, explainable, and auditable.

---

## 2. Product scope

### 2.1 MVP scope

Build the following for the hackathon submission:

1. A Jira project page or release panel.
2. Release selection by Jira fix version, release epic, or deployment issue.
3. Context collection from Jira, Confluence, Bitbucket, and the Teamwork Graph.
4. A normalised release-context model.
5. Five deterministic risk checks.
6. Decision-drift detection.
7. A release confidence score and evidence-linked risk report.
8. A Rovo agent with conversational release analysis.
9. Rovo actions for context retrieval, risk analysis, drift detection, and checklist creation.
10. Three read-only MCP tools.
11. One safe write action: create a pre-release checklist.
12. A polished public demo video.

### 2.2 Out of scope for MVP

Do not build these initially:

- Full enterprise SSO or custom identity system.
- Multi-cloud deployment infrastructure.
- Complex external system integrations beyond one optional connector.
- Real-time streaming updates.
- Full natural-language querying over every Atlassian object.
- Custom ML model training.
- Extensive admin console.
- Mobile app.
- General-purpose project-management replacement.

These can be mentioned as roadmap items, but should not consume hackathon time.

---

## 3. System architecture

### 3.1 High-level architecture

```text
Jira panel / Confluence surface
             |
      React Custom UI
             |
   Forge resolver functions
             |
+-------------+-------------+--------------+
|             |             |              |
Context      Risk &        Decision       Rovo Agent +
Collector    Confidence    Drift          MCP Tools
|             Engine        Engine         |
|             |             |              |
Jira REST    Rules +       Claim          Agent actions
Confluence   scoring       extraction     rovo:mcp
Bitbucket    Evidence      Semantic       Forge functions
Teamwork     store         matching       Permission checks
Graph API    LLM           Verification
             explanation
             |
       Forge Storage
```

### 3.2 Architectural principles

1. **Deterministic first, AI second.**  
   Use code and rules to determine facts and risks. Use the LLM to extract structured claims, explain findings, and answer questions.

2. **Evidence-bound answers.**  
   Every risk, recommendation, and agent response must cite evidence: issue keys, page titles, PR numbers, people, timestamps, or graph relationships.

3. **Permission-aware by default.**  
   Every API request and action must operate under the invoking user's permissions. Never expose data the user cannot already access.

4. **Actionable output.**  
   Every risk should include a recommended next action.

5. **Narrow product surface.**  
   Focus on release readiness and decision drift rather than becoming a generic AI project assistant.

6. **Testable core.**  
   The risk engine, drift engine, scoring logic, and evidence model should be independent of Atlassian APIs where possible.

---

## 4. Technical stack

### 4.1 Required technologies

| Layer | Technology | Purpose |
|---|---|---|
| App platform | Atlassian Forge | Serverless app runtime, modules, permissions, deployment |
| CLI | Forge CLI | Create, deploy, install, lint, and logs |
| Frontend | React + TypeScript | Jira panel and release confidence UI |
| UI components | Atlassian Design System | Native-looking Atlassian interface |
| Backend | Node.js + TypeScript | Forge functions, resolvers, context engine |
| Jira integration | Jira REST API v3 | Issues, releases, links, comments, users |
| Confluence integration | Confluence REST API v2 | Decision pages, history, labels, content |
| Code context | Bitbucket REST API | Repositories, branches, PRs, reviewers, merge state |
| Context graph | Teamwork Graph API | People, teams, work, goals, dependencies, related content |
| Agent | Forge Rovo agent | Conversational release analyst |
| Actions | Forge `rovo:action` | Callable functions used by the Rovo agent |
| MCP | Forge `rovo:mcp` | Expose actions as MCP tools |
| Storage | Forge Storage | Snapshots, findings, preferences, audit trail |
| AI | LLM API via Forge backend | Claim extraction, semantic matching, explanation |
| Testing | Vitest or Jest | Unit and integration tests |
| Version control | Git + GitHub | Source control and submission repository |

### 4.2 Skills required

You should be comfortable with:

- TypeScript and asynchronous JavaScript.
- React component design and state management.
- REST API integration.
- GraphQL basics.
- JSON schema design.
- Prompt engineering and structured output.
- Authentication, permissions, and audit logging.
- Testing business logic.
- Debugging deployed serverless functions.
- Product UX and demo storytelling.

New Atlassian-specific skills to learn:

- Forge manifest configuration.
- Forge Custom UI bridge.
- Forge resolver invocation.
- Jira, Confluence, and Bitbucket API scopes.
- Rovo agent and action modules.
- `rovo:mcp` module.
- Teamwork Graph object and relationship types.
- Teamwork Graph per-object scopes.

---

## 5. Forge app structure

### 5.1 Recommended repository layout

```text
contextguard/
├── manifest.yml
├── package.json
├── tsconfig.json
├── README.md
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

### 5.2 Core manifest modules

The `manifest.yml` should declare:

- A Jira project page or panel.
- Forge functions for UI rendering and backend resolvers.
- A Rovo agent.
- Rovo actions.
- MCP tools.
- Required OAuth scopes.
- Frontend resources.
- App storage entitlements if required.

---

## 6. Data model

### 6.1 Release context

```ts
export type ReleaseContext = {
  releaseId: string;
  title: string;
  status: string;
  dueDate?: string;
  issues: JiraIssue[];
  decisions: DecisionRecord[];
  requirements: RequirementPage[];
  pullRequests: PullRequest[];
  dependencies: Dependency[];
  owners: Person[];
  teams: Team[];
  incidents: Incident[];
  goals?: Goal[];
  evidence: EvidenceLink[];
  collectedAt: string;
};
```

### 6.2 Jira issue

```ts
export type JiraIssue = {
  id: string;
  key: string;
  summary: string;
  status: string;
  type: string;
  assignee?: Person;
  reporter?: Person;
  labels: string[];
  acceptanceCriteria?: string;
  description?: string;
  comments: IssueComment[];
  linkedIssues: IssueLink[];
  fixVersions: string[];
  url: string;
  updatedAt: string;
};
```

### 6.3 Decision record

```ts
export type DecisionRecord = {
  id: string;
  pageId: string;
  title: string;
  status: 'proposed' | 'accepted' | 'superseded' | 'rejected';
  ownerId?: string;
  approvers: Person[];
  currentVersion: number;
  content: string;
  claims: DecisionClaim[];
  url: string;
  lastModified: string;
};
```

### 6.4 Decision claim

```ts
export type DecisionClaim = {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  constraint?: string;
  sourcePageId: string;
  sourceVersion: number;
  confidence: number;
  extractedAt: string;
};
```

Example:

```ts
{
  id: 'claim-001',
  subject: 'Refunds under £50',
  predicate: 'must be processed',
  object: 'synchronously',
  constraint: 'for amounts below £50',
  sourcePageId: 'refund-policy-v3',
  sourceVersion: 4,
  confidence: 0.94,
  extractedAt: '2026-11-20T10:00:00Z'
}
```

### 6.5 Pull request

```ts
export type PullRequest = {
  id: string;
  repository: string;
  title: string;
  state: 'OPEN' | 'MERGED' | 'DECLINED';
  author: Person;
  reviewers: Person[];
  approvals: number;
  linkedIssues: string[];
  riskLevel: 'low' | 'medium' | 'high';
  url: string;
  updatedAt: string;
};
```

### 6.6 Risk finding

```ts
export type RiskFinding = {
  id: string;
  ruleId: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  type:
    | 'blocker'
    | 'decision-drift'
    | 'missing-review'
    | 'dependency'
    | 'ownership'
    | 'test-gap'
    | 'stale-requirement'
    | 'incident-follow-up';
  title: string;
  explanation: string;
  evidence: EvidenceLink[];
  affectedObjects: string[];
  recommendedAction: string;
  scoreImpact: number;
  detectedAt: string;
};
```

### 6.7 Evidence link

```ts
export type EvidenceLink = {
  id: string;
  label: string;
  type: 'jira-issue' | 'confluence-page' | 'pull-request' | 'person' | 'dependency' | 'graph-relationship';
  url?: string;
  objectKey?: string;
  timestamp?: string;
};
```

---

## 7. Context collection

### 7.1 Jira collector

Collect:

- Release epic or fix version.
- Issues associated with the release.
- Issue status, type, labels, assignees, and reporters.
- Issue links, blockers, dependencies, and parent/child relationships.
- Comments and recent activity.
- Acceptance criteria from description or custom field.
- Fix versions.
- Owners and participants.

Checks:

- Open blocker issues.
- Issues not in a completion state.
- Missing acceptance criteria.
- Issues with no assignee.
- Stale issues with no recent activity.
- Cross-project dependencies.

### 7.2 Confluence collector

Collect:

- Decision records and architecture decision records.
- Requirement and specification pages.
- Page labels.
- Page history and version metadata.
- Links between pages and Jira issues.
- Page owners and approvers.
- Recent edits.

Checks:

- Decision pages modified after implementation began.
- Requirements changed after linked work started.
- Missing owner or approver.
- Superseded decisions still linked to active work.
- Pages with no recent review.

### 7.3 Bitbucket collector

Collect:

- Repositories related to the release.
- Branches and pull requests.
- PR state, author, reviewers, approvals, and merge status.
- PR descriptions and linked Jira issues.
- Changed files, if accessible.
- Deployment branch or release branch metadata.

Checks:

- Open PRs with no reviewers.
- High-risk PRs without approval.
- Merged PRs linked to incomplete issues.
- PRs referencing outdated decisions.
- Missing deployment evidence.
- Release branch containing unexplained changes.

### 7.4 Teamwork Graph collector

Use the Teamwork Graph API to discover relationships that individual REST APIs do not reveal.

Query for:

- People connected to work and decisions.
- Teams connected to projects, services, and goals.
- Related Confluence content.
- Dependencies between work items.
- Goals connected to delivery work.
- External entities connected to incidents or services.

The Teamwork Graph API uses a two-layer query model: graph traversal expressed through Cypher-style queries and wrapped in GraphQL. It requires appropriate per-object scopes for both starting and returned object types. [Atlassian Teamwork Graph documentation]

### 7.5 Optional external connector

If time permits, connect one external source:

- Deployment system.
- Test-result system.
- Incident-management system.
- Monitoring system.
- Internal service catalogue.
- Customer support system.

For the hackathon, use a simple mock connector or a static JSON fixture if a real integration becomes time-consuming.

---

## 8. Risk engine

### 8.1 MVP risk rules

Implement these five rules first.

| Rule | Severity | Detection logic | Recommended action |
|---|---|---|---|
| Open release blockers | Critical | Issues labelled `release-blocker`, or linked as blocks, remain unresolved | Resolve, reassign, or explicitly waive each blocker |
| Missing acceptance criteria | Medium | Release issues lack acceptance criteria or have very short criteria | Ask owner to add testable acceptance criteria |
| Unreviewed pull requests | High | PR is open, has no reviewers, or has no approvals | Assign reviewer and require approval |
| Dependency not ready | Critical | Linked dependency, service, team, or external work is incomplete | Confirm readiness or delay release |
| Decision drift | High | A decision or requirement changed after implementation began and conflicts with active work | Confirm intent with decision owner and update affected work |

### 8.2 Additional rules

Add only after the MVP works:

| Rule | Severity | Detection logic |
|---|---|---|
| Missing owner | Medium | Critical issue, dependency, or decision has no owner |
| Stale requirement | Medium | Requirement page has not been reviewed recently |
| Inactive owner | Medium | Owner has had no recent Atlassian activity |
| Missing test evidence | High | Release item lacks test result, test issue, or QA approval |
| Incident follow-up incomplete | High | Related incident has open action items |
| Goal misalignment | Medium | Release work has no link to an active goal |
| Approval gap | High | Required approver has not approved |

### 8.3 Risk finding lifecycle

```text
Collect context
      |
Run deterministic rules
      |
Create structured findings
      |
Attach evidence links
      |
Calculate score
      |
Generate LLM explanation
      |
Render UI / expose to Rovo
```

### 8.4 Confidence scoring

Use a transparent weighted scoring model.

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

```ts
export function calculateConfidence(findings: RiskFinding[]): number {
  const penalty = findings.reduce(
    (total, finding) => total + finding.scoreImpact,
    0
  );

  return Math.max(0, Math.min(100, 100 - penalty));
}
```

Display both:

- Final score.
- Itemised deductions.

Example:

```text
Release confidence: 68 / 100

Deductions:
- Critical dependency not ready: -20
- Decision drift detected: -20
- Unreviewed high-risk PR: -10
- Two issues missing acceptance criteria: -10
```

---

## 9. Decision-drift engine

This is the key differentiator.

### 9.1 Pipeline

```text
Confluence decision/requirement pages
             |
Extract structured claims
             |
Compare page versions
             |
Identify changed, removed, or contradictory claims
             |
Match claims to Jira issues and PRs
             |
Verify candidate matches
             |
Create drift finding
             |
Recommend action
```

### 9.2 Claim extraction

Use an LLM to extract claims into a strict JSON structure.

Prompt pattern:

```text
Extract factual, testable decisions from the following Confluence page.

Return JSON matching this schema:
{
  "claims": [
    {
      "subject": "string",
      "predicate": "string",
      "object": "string",
      "constraint": "string or null",
      "confidence": number between 0 and 1
    }
  ]
}

Rules:
- Extract only explicit decisions or constraints.
- Do not infer unstated requirements.
- Ignore background information.
- Preserve the page's current meaning.
- Mark uncertain extractions with lower confidence.
```

Validate the response against a JSON schema before storing it.

### 9.3 Version comparison

For each decision page, compare:

- Previous version claims.
- Current version claims.
- Added claims.
- Removed claims.
- Changed claims.
- Contradictory claims.

Example:

```text
Previous claim:
Refunds under £50 must be processed asynchronously.

Current claim:
Refunds under £50 must be processed synchronously.

Result:
CONTRADICTION
```

### 9.4 Matching to implementation

Use a three-stage matching process.

1. **Deterministic matching**
   - Jira issue keys.
   - Confluence page links.
   - Labels.
   - Components.
   - Repository names.
   - Direct links.

2. **Semantic matching**
   - Embed decision claims.
   - Embed issue summaries, descriptions, acceptance criteria, and PR descriptions.
   - Retrieve top candidate matches.

3. **LLM verification**
   - Give the model only the candidate pair.
   - Ask whether the implementation actually relates to the claim.
   - Require a confidence score and explanation.
   - Reject low-confidence matches.

### 9.5 Drift finding output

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

Evidence:
- Refund Policy v3, version 4
- PAY-104
- PAY-118
- PR #490

Recommended action:
Confirm the intended approach with Priya, then update the affected tickets or reopen the decision.
```

---

## 10. Rovo agent

### 10.1 Agent purpose

ContextGuard is a release and decision-confidence assistant.

It should:

- Identify the release being discussed.
- Retrieve context before answering.
- Explain risks with evidence.
- Identify decision drift.
- Recommend concrete next actions.
- Create checklists or follow-up work only when explicitly requested.

### 10.2 Agent prompt

Create `prompts/contextguard-agent.md`:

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

### 10.3 Agent actions

| Action | Type | Input | Output |
|---|---|---|---|
| `get-release-context` | Read | `releaseId` | Issues, pages, PRs, owners, dependencies, graph relationships |
| `get-release-risk-report` | Read | `releaseId` | Findings, confidence score, evidence |
| `get-decision-drift` | Read | `releaseId` | Changed decisions and affected implementation |
| `create-release-checklist` | Write | `releaseId`, `findingIds` | Created checklist tasks |
| `post-release-brief` | Write | `releaseId`, `format` | Confluence page or Jira comment |

### 10.4 Example conversation

```text
User: Can we ship Payments v4.2 on Friday?

ContextGuard:
Not confidently. There are two critical blockers:

1. The Fraud service v2.1 dependency has not been deployed.
2. The refund-processing decision changed after implementation began.

PR #490 also remains unreviewed.

Recommended actions:
- Confirm the refund approach with Priya.
- Request review from Daniel.
- Hold deployment until the Fraud service dependency is verified.

Evidence:
- Refund Policy v3, version 4
- PAY-104
- PAY-118
- PR #490
- Dependency: Fraud service v2.1
```

---

## 11. MCP tools

### 11.1 Read-only tools

Expose these first:

| Tool | Purpose |
|---|---|
| `get_release_context` | Return release issues, pages, PRs, owners, dependencies, and graph relationships |
| `get_release_risk_report` | Return ranked risks, confidence score, and evidence |
| `get_decision_drift` | Return decision changes and affected implementation |

### 11.2 Write tools

Add only after permission handling is complete:

| Tool | Purpose |
|---|---|
| `create_release_checklist` | Create checklist tasks from identified risks |
| `assign_follow_up` | Create or assign a follow-up Jira issue |
| `post_release_brief` | Publish a readiness summary to Confluence or Jira |

### 11.3 Tool contract

Each tool should have:

- A clear name.
- A concise description.
- Typed input parameters.
- Typed output.
- Explicit permission checks.
- Evidence-based responses.
- Safe error handling.

Example:

```ts
export async function getReleaseRiskReport(input: {
  releaseId: string;
}): Promise<ReleaseRiskReport> {
  await assertUserCanAccessRelease(input.releaseId);

  const snapshot = await getOrCreateReleaseSnapshot(input.releaseId);

  return {
    releaseId: snapshot.releaseId,
    confidence: snapshot.confidence,
    findings: snapshot.findings,
    generatedAt: snapshot.generatedAt
  };
}
```

---

## 12. Frontend implementation

### 12.1 Main screens

#### Release selector

- Select a Jira fix version, release epic, or deployment issue.
- Show recently viewed releases.
- Show context freshness.

#### Confidence header

- Score out of 100.
- Status: Ready, At risk, Blocked.
- Last refreshed timestamp.
- One-line verdict.
- Refresh button.

#### Risk cards

Each card includes:

- Severity badge.
- Risk title.
- Plain-language explanation.
- Evidence links.
- Affected issues, PRs, pages, or people.
- Recommended action.
- Action button.

#### Context map

Show relationships between:

- Release epic
- Issues
- Decisions
- Requirements
- PRs
- Dependencies
- Owners
- Teams

Start with a simple grouped list or matrix. A complex graph visualisation is optional.

#### Decision-drift panel

Show:

- Previous decision.
- Current decision.
- Date of change.
- Affected work.
- Evidence links.
- Recommended resolution.

#### Action bar

Buttons:

- Generate checklist.
- Ask ContextGuard.
- Post release brief.
- Refresh context.
- Export report.

### 12.2 UI states

Design all of these:

- Loading.
- Empty release.
- No risks found.
- Critical risks found.
- Permission denied.
- API error.
- Stale context.
- Context refreshing.
- Action succeeded.
- Action failed.

### 12.3 Example UI copy

```text
Release confidence: 68 / 100
Status: At risk

ContextGuard found 2 critical risks, 2 medium risks, and 1 decision conflict.

Top risk:
Fraud service v2.1 dependency is not ready for release.

Recommended action:
Confirm deployment readiness with the Payments Platform team before Friday.
```

---

## 13. Permissions and security

### 13.1 Permission rules

- Use `api.asUser()` for user-context API requests wherever possible.
- Never expose data the current user cannot access.
- Validate release access before returning context.
- Validate write permissions before creating issues, comments, or pages.
- Log every write action with user, release, action, timestamp, and evidence references.
- Do not place secrets in frontend code.
- Store secrets using Forge secure storage or environment secrets, not in the repository.

### 13.2 Required scope planning

Start with the minimum scopes needed:

- Jira read scopes for issues, users, and work.
- Confluence read scopes for pages and content.
- Confluence write scope only if posting briefs.
- Bitbucket read scope for repositories and pull requests.
- Teamwork Graph read scopes for each object type queried.
- Jira write scope only for checklist and follow-up creation.

Teamwork Graph scopes are object-specific. A query needs scopes for the object type where the query starts and for every object type it returns. [Atlassian Teamwork Graph scope documentation]

### 13.3 Audit trail

Store:

```ts
type AuditEvent = {
  id: string;
  userId: string;
  releaseId: string;
  action: string;
  timestamp: string;
  inputSummary: string;
  evidenceReferences: string[];
  result: 'success' | 'failure';
  errorMessage?: string;
};
```

This is especially important for write actions and Marketplace readiness.

---

## 14. Testing plan

### 14.1 Unit tests

Test:

- Each risk rule.
- Confidence scoring.
- Claim extraction validation.
- Claim comparison.
- Drift classification.
- Semantic-match filtering.
- Evidence-link generation.
- Permission checks.
- Resolver error handling.

### 14.2 Example risk test

```ts
test('flags unreviewed high-risk pull request', () => {
  const context = makeContext({
    pullRequests: [
      makePullRequest({
        state: 'OPEN',
        reviewers: [],
        riskLevel: 'high'
      })
    ]
  });

  const findings = runRiskRules(context);

  expect(findings).toContainEqual(
    expect.objectContaining({
      ruleId: 'unreviewed-pr',
      severity: 'high'
    })
  );
});
```

### 14.3 Example drift test

```ts
test('detects contradictory decision change', () => {
  const previous = makeClaim({
    subject: 'Refunds under £50',
    predicate: 'must be processed',
    object: 'asynchronously'
  });

  const current = makeClaim({
    subject: 'Refunds under £50',
    predicate: 'must be processed',
    object: 'synchronously'
  });

  const result = compareClaims([previous], [current]);

  expect(result.contradictions).toHaveLength(1);
});
```

### 14.4 Integration test scenarios

Create seeded demo data for:

- Clean release.
- Release with a blocker.
- Release with decision drift.
- Release with missing dependency.
- Release with no linked PRs.
- Release with incomplete acceptance criteria.
- Release with missing owner.
- Release with prior incident follow-up.

### 14.5 Manual QA checklist

- App loads for authorised users.
- App shows a clear permission error for unauthorised users.
- Release selector works.
- Context refresh works.
- Risk cards display evidence.
- Decision edit creates a drift finding.
- Rovo agent answers using evidence.
- Rovo agent does not hallucinate owners or dates.
- MCP read tools work.
- Checklist creation works.
- Checklist creation is permission-checked.
- No secrets appear in logs.

---

## 15. Demo dataset

Create a fictional release:

**Release:** Atlas Payments v4.2  
**Target date:** Friday  
**Team:** Payments Platform  
**Related teams:** Fraud, Mobile, Customer Support

### 15.1 Intentional issues

Include:

- One completed feature with clean PRs and tests.
- One feature with a changed Confluence decision but stale implementation tickets.
- One dependency owned by another team that is not ready.
- One high-risk PR with no review.
- One issue with no acceptance criteria.
- One prior incident whose follow-up action is closed.
- One owner who has not been active recently.
- One requirement page with a recent edit.
- One goal linked to the release.

### 15.2 Example release content

| Item | Type | State | Purpose in demo |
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

---

## 16. Development schedule

### Week 1: Foundation and validation

**Goal:** Prove the Forge, Rovo, and Teamwork Graph foundations work.

Tasks:

- Create Atlassian developer site.
- Install Forge CLI.
- Create Forge app.
- Deploy Hello World Jira panel.
- Deploy Hello World Rovo agent.
- Verify Rovo availability.
- Verify Teamwork Graph access and scopes.
- Create demo Jira project.
- Add initial release epic and issues.
- Create initial Confluence decision pages.
- Create initial Bitbucket repository and PRs.

Deliverable:

- A Forge app with a working Jira panel and a working Rovo agent.

### Week 2: Context engine

**Goal:** Assemble complete release context.

Tasks:

- Implement Jira collector.
- Implement Confluence collector.
- Implement Bitbucket collector.
- Implement Teamwork Graph collector.
- Define `ReleaseContext` model.
- Build context normalisation.
- Add Forge Storage snapshot.
- Build release selector UI.
- Build basic context map UI.

Deliverable:

- A panel that shows release issues, decisions, PRs, owners, and dependencies.

### Week 3: Risk and drift intelligence

**Goal:** Produce meaningful, evidence-linked findings.

Tasks:

- Implement five MVP risk rules.
- Implement confidence scoring.
- Implement decision-claim extraction.
- Implement claim version comparison.
- Implement semantic matching.
- Implement LLM verification.
- Generate structured risk findings.
- Build risk cards.
- Build decision-drift panel.
- Add evidence links.

Deliverable:

- A release confidence report with risks, score, evidence, and recommendations.

### Week 4: Rovo agent and MCP

**Goal:** Make the intelligence conversational and reusable.

Tasks:

- Write Rovo agent prompt.
- Implement `get-release-context`.
- Implement `get-release-risk-report`.
- Implement `get-decision-drift`.
- Implement `create-release-checklist`.
- Add permission checks.
- Add audit logging.
- Implement three MCP read tools.
- Test MCP tools.
- Add release-brief generation.

Deliverable:

- A working Rovo agent and MCP toolset.

### Week 5: Polish and submission

**Goal:** Make the submission credible and demo-ready.

Tasks:

- Improve UI states.
- Add onboarding instructions.
- Add error handling.
- Add tests.
- Optimise demo data.
- Record public YouTube demo video.
- Write README and judge instructions.
- Prepare installation link.
- Complete Devpost submission.
- Submit early.

Deliverable:

- Complete Codegeist submission.

---

## 17. Demo video plan

Keep the video under five minutes.

### 17.1 Script outline

| Time | Section | Content |
|---|---|---|
| 0:00–0:30 | Problem | Releases fail because context is scattered across Jira, Confluence, Bitbucket, teams, and dependencies |
| 0:30–1:15 | Context assembly | Open a release epic; ContextGuard builds a connected context view |
| 1:15–2:15 | Risk analysis | Show confidence score, critical blockers, missing reviews, and dependency risks |
| 2:15–3:15 | Decision drift | Edit a Confluence decision; show affected Jira issues and PRs |
| 3:15–4:00 | Rovo agent | Ask, “Can we ship this release?” and receive an evidence-linked answer |
| 4:00–4:45 | Action and MCP | Create checklist, assign owner, show MCP tools |
| 4:45–5:00 | Impact | Explain reduced surprises, faster release decisions, and traceable delivery context |

### 17.2 Demo narrative

> Engineering teams ship with incomplete context. Requirements change, dependencies move, reviews stall, and decisions get revised after implementation has started.  
>   
> ContextGuard connects a release’s work, decisions, code, people, and dependencies into one confidence view. It identifies not only what is unfinished, but why it creates risk and what should happen next.  
>   
> Here, ContextGuard detects that a refund decision changed after implementation began. It links the changed decision to the affected tickets and pull request, then recommends confirming the approach with the decision owner.  
>   
> The Rovo agent can answer release-readiness questions using evidence, and the same capabilities are exposed through MCP tools for other agents and workflows.

---

## 18. Submission checklist

### 18.1 Technical checklist

- [ ] Forge app deploys successfully.
- [ ] App installs on an Atlassian Cloud site.
- [ ] Jira panel loads.
- [ ] Release selector works.
- [ ] Jira context collection works.
- [ ] Confluence context collection works.
- [ ] Bitbucket context collection works.
- [ ] Teamwork Graph queries work.
- [ ] Risk rules produce findings.
- [ ] Confidence score is calculated.
- [ ] Decision drift is detected.
- [ ] Evidence links are correct.
- [ ] Rovo agent works.
- [ ] Rovo actions work.
- [ ] MCP tools work.
- [ ] Checklist creation works.
- [ ] Permissions are enforced.
- [ ] Error states are handled.
- [ ] Logs do not expose secrets.

### 18.2 Submission assets

- [ ] Public GitHub repository.
- [ ] Clear README.
- [ ] Installation instructions.
- [ ] Demo credentials or test-site access instructions.
- [ ] Public YouTube demo video.
- [ ] Screenshots.
- [ ] Architecture diagram.
- [ ] Feature explanation.
- [ ] Bonus-track explanation.
- [ ] Devpost project description.
- [ ] Category selected.
- [ ] Bonus prizes declared.
- [ ] Submission completed before deadline.

### 18.3 Judge-facing explanation

Clearly state:

- What problem ContextGuard solves.
- Who uses it.
- How it uses Forge.
- How it uses Rovo.
- How it uses MCP.
- How it uses Teamwork Graph.
- What data sources it connects.
- What the user can do after receiving an insight.
- What makes it different from a generic Jira AI summariser.

---

## 19. Success criteria

The project is successful if a reviewer can understand within two minutes:

1. What release is being assessed.
2. Why the release is or is not ready.
3. Which evidence supports each risk.
4. Which person or team should act.
5. What action ContextGuard recommends.
6. How the Rovo agent adds value beyond a static dashboard.
7. How MCP makes the capability reusable.
8. How Teamwork Graph provides context beyond a normal Jira query.

---

## 20. Final recommendation

Build **ContextGuard** as a focused release-readiness and decision-drift product.

Do not attempt to build a broad AI project-management platform. The winning version should do one thing exceptionally well:

> Turn connected delivery context into a clear, evidence-backed release decision.

The MVP should be polished, permission-aware, explainable, and action-oriented. The differentiator is not “AI in Jira”; it is **decision drift detection plus release confidence reasoning grounded in Atlassian’s connected work graph.**
