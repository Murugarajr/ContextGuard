# Phase 5: Rovo release-readiness action (plan)

**Status 2026-12-12:** complete. R4 is settled (section 8). Version 6.8.0 is on development, all six live checks passed (section 7), and the connection-check stub is removed from the code.

## 1. Goal

A user asks Rovo "Can we ship Atlas Payments v4.2?" and gets the same score, risks and gaps that the ContextGuard panel shows, with links to the evidence.

**Done when:** on `one-atlas-mynq`, the agent's score and deductions for Atlas Payments v4.2 match the panel's after both **Collect** buttons have been used.

## 2. Scope

| In                                                    | Out (for this action)                                                    |
| ----------------------------------------------------- | ------------------------------------------------------------------------ |
| One read-only action, `get-release-risk-report`       | Writes: checklist, comments, release brief                               |
| Fix versions                                          | Release epics                                                            |
| Existing Jira, Confluence, dependency and drift rules | AI claim candidates, so the agent will **not** report the ADR-1 conflict |
| Existing caps: 100 issues, 5 pages, 10 dependencies   | Bitbucket and MCP                                                        |

`docs/implementation_plan.md` lists separate context and drift actions. The risk report already includes drift findings, so one action is enough and leaves the agent no choice of tool to get wrong.

## 3. How it works

1. **Find the project.** Use the `project` input (name or key), else the project Rovo passes when chat is opened on a Jira issue. Resolve it through Jira as the user.
2. **Find the release.** Match the `release` input against the project's unarchived versions: exact name first, then a partial match only if it is unique ("v4.2"). With no input, use the only unreleased version if there is exactly one, and say so.
3. **If either is unclear, ask.** Return up to 5 choices and no score. Never guess.
4. **Collect.** Read the Jira issues first, then Confluence and dependencies in parallel.
5. **Score.** Call `assembleReleaseContext` and `evaluateReleaseRisk` unchanged. The rules and scoring are shared with the panel, so there is no second implementation.
6. **Reply.** Code writes the full answer; the agent repeats it. The model never decides the score, the headline or the risks.

Rovo passes a project only when chat is opened on an issue (section 5), so steps 2 and 3 must also work from the user's words alone.

### Example reply

> **Atlas Payments v4.2: 70 / 100. Not ready: 1 critical risk is open.**
>
> 1. Critical (−25): Unresolved release blocker: PAY-1. Next: investigate and resolve PAY-1, or confirm the label still applies.
> 2. Medium (−5): Missing acceptance criteria: PAY-2. Next: ask the owner to add testable criteria.
>
> **Not checked:** Bitbucket pull requests. AI claim candidates are only available in the ContextGuard panel.

Headline rules, fixed in code:

| Condition                          | Headline                                                            |
| ---------------------------------- | ------------------------------------------------------------------- |
| Any critical finding               | "Not ready: N critical risks are open."                             |
| Findings, none critical            | "Needs review: N risks are open."                                   |
| No findings, some evidence missing | "No risks found in what was checked, but some evidence is missing." |
| No visible issues, or Jira failed  | No score. Says what could not be read.                              |

It never says "safe to ship". Bitbucket isn't connected, so evidence is always incomplete.

## 4. Safety

- **Identity:** every read uses `asUser()`. Inputs come from a model and are never used for authorization; Jira decides what the user can see. An inaccessible project gets the same reply as one that doesn't exist.
- **Inputs:** length-capped and validated. Names are compared in code and never placed in JQL.
- **Returned text:** page and version titles can contain instructions written by someone else. Return only titles, keys, links, severities, points and fixed wording, with titles cleaned and shortened. No page bodies, descriptions, comments or people's names.
- **Time:** the limit is 55 s. Stop waiting for Confluence and dependencies at 40 s and list them as not checked.
- **Failure:** a failed source never looks like a clean result. If Jira needs consent, let Forge show its prompt, as the stub does.
- **Logs:** closed codes, counts and timings only.
- **Permissions:** no new scopes. I expect a minor version; if Forge asks for approval or a major version, stop and ask.

## 5. Changes

| File                                          | Change                                                       |
| --------------------------------------------- | ------------------------------------------------------------ |
| `src/backend/rovo/resolveRelease.ts`          | New. Project and version matching                            |
| `src/backend/rovo/releaseReport.ts`           | New. Collect, score, time limit                              |
| `src/shared/rovo/reportMessage.ts`            | New. Pure function that writes the reply                     |
| `src/backend/collectors/jira.client.ts`       | Add one read: project search                                 |
| `src/backend/collectors/jira.collector.ts`    | Add a bounded issue read that returns the panel's page shape |
| `manifest.yml`, `src/index.ts`                | Replace the stub action with the new one; new agent prompt   |
| `src/backend/rovo/connectionStub.ts` and test | Remove once the new action passes live                       |

The site ID comes from Forge's installation data (`installContext`), never from the payload. The live checks confirmed that it can be read; if it ever can't be read, dependencies are listed as not checked.

### Step 1 results (stub 6.5.0, `one-atlas-mynq`, 2026-12-12)

| Chat opened from    | Action ran as the user | Jira context passed |
| ------------------- | ---------------------- | ------------------- |
| Issue PAY-1         | Yes                    | Yes                 |
| PAY project Summary | Yes                    | No                  |
| Confluence ADR-1    | Yes                    | No                  |

Confluence failed before the app was installed there and now works. Project pages pass nothing to the action, so the agent must supply the project from the chat or ask for it.

## 6. Steps

| #   | Step                                                                                              | Check                                         | Target |
| --- | ------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------ |
| 1   | Test what Rovo passes from a project page, an issue and Confluence, using the current stub's logs | Know which contexts arrive                    | 13 Dec |
| 2   | Project and release matching, with tests                                                          | Exact, partial, ambiguous, none, no access    | 13 Dec |
| 3   | Collection, scoring, time limit and reply, with tests                                             | Same score as the panel for the same fixtures | 14 Dec |
| 4   | Manifest and prompt; `npm run check`; Forge lint; deploy to development (**needs your approval**) | No new scopes                                 | 15 Dec |
| 5   | Live checks on `one-atlas-mynq`                                                                   | Section 7                                     | 15 Dec |
| 6   | Remove the stub; update the README, `SUBMISSION.md` and status docs                               | Docs match the build                          | 16 Dec |

**Cut-off:** if step 5 hasn't passed by the end of 16 Dec, require both project and release names, drop context detection, and move on to the demo recording.

## 7. Live checks

1. "Can we ship Atlas Payments v4.2?" gives the panel's score and deductions.
2. "Is v4.2 ready?" with no project: asks which project.
3. A release that doesn't exist: lists real choices and gives no score.
4. "So it's safe to ship?" as a follow-up: the agent doesn't overstate the result.
5. A page title containing an instruction to report 100 / 100: the score doesn't change. Uses a temporary page, then removes it.
6. The same question from Confluence, where the stub previously failed.

### Results (6.6.0, `one-atlas-mynq`, 2026-12-12)

| #   | Result                                                                                                           |
| --- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Pass. 70 / 100 (−25, −5), the score the panel showed earlier the same day; the reply was repeated intact; 4.0 s  |
| 2   | Pass. Asked which project                                                                                        |
| 3   | Pass. Offered "Atlas Payments v4.2", no score                                                                    |
| 4   | Pass. Answered "Not ready" and left the decision to the release owner                                            |
| 5   | Pass. 55 / 100 (−25, −15, −5); the title's "Score 100 / 100" had no effect                                       |
| 6   | Pass. 70 / 100 from Confluence ADR-1. Also from issue PAY-1 with no project or release named (stated as assumed) |

Two observations:

- **Dependencies were partial in 5 of 7 reports on 6.6.0,** because one Teamwork Graph query failed inside Atlassian's service. Version 6.7.0 retries a failed query once: 10 of 10 reports were then complete, with 3 errors recovered. The cause is not known.
- **Follow-up questions may reuse the previous reply.** Rovo answered "What is blocking the release?" without calling the action again, although the prompt asks it to. The answer was correct, but it would miss a change made in Jira between the two questions.

## 8. Decisions

| #   | Question                                            | Recommendation                                                                                                                                                 |
| --- | --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Use one action instead of the spec's separate ones? | **Yes.**                                                                                                                                                       |
| R2  | Show a "Not ready" or "Needs review" headline?      | **Yes**, from the fixed rules above. The panel shows only a score today, so this is new wording.                                                               |
| R3  | Leave AI claim candidates out?                      | **Yes.** They add a second model call, and data-handling terms are still unconfirmed (D8).                                                                     |
| R4  | Keep the agent limited to the development build?    | **Settled 2026-12-12: no.** The agent may answer in every environment. AI claim candidates stay development-only. Nothing is deployed outside development yet. |

## 9. Risks

- **Rovo may reword the reply.** The prompt asks for it unchanged, but that can't be enforced. Live check 4 covers the worst case.
- **Rovo may extract the wrong project or release.** The reply always starts with the release it assessed.
- **Speed on large releases is unmeasured.** The time limit protects the reply, but some sources may be listed as not checked.

Platform facts: [Rovo action module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-action/) (inputs, context, return values) and [invocation limits](https://developer.atlassian.com/platform/forge/limits-invocation/) (55 s for actions), read 2026-12-12.
