# ContextGuard submission preparation

**Updated:** 2026-12-12. **Deadline:** 22 December 2026, 12:00 PM PST.

**Status:** the app works on development version `6.7.0`. It is not ready to submit: the access decision, the video and the Devpost entry are open (see [Still to do](#still-to-do)).

## What it is

**Problem:** teams approve releases from ticket status alone. Changed decisions, unready dependencies and missing evidence are spread across Jira and Confluence, so risks surface late.

**Who it helps:** release managers, engineering leads, product managers and QA leads.

**What it does:** ContextGuard reads a Jira release and its linked evidence, then gives a confidence score out of 100. Every finding has a link and a next step. It lists what it could not check, so missing evidence never looks like a pass.

**How it differs from an AI summary:** fixed rules in code decide the score and findings, so the same evidence always gives the same result. AI is used for one separate, labelled job: pointing out possible conflicts for a person to check. It never changes the score.

## How it uses Atlassian's platform

| Part             | Use in ContextGuard                                                                     | Status                      |
| ---------------- | --------------------------------------------------------------------------------------- | --------------------------- |
| Forge            | Jira project page, backend functions and storage for snapshots                          | Working, development        |
| Jira, Confluence | Versions, epics, issues and linked pages with their history, read as the signed-in user | Working, development        |
| Teamwork Graph   | "Blocked by" dependencies outside the release                                           | Working, development        |
| Rovo agent       | Answers release-readiness questions with the same score, risks and links as the panel   | Working, development        |
| Forge LLMs       | Suggests possible conflicts between decision pages and issues, using Claude Haiku 5.5   | Development only, see below |
| MCP tools        | None                                                                                    | Not built                   |
| Bitbucket        | None; every assessment says pull requests were not checked                              | Not built                   |

**Bonus tracks:** Rovo agent and Teamwork Graph have working features. MCP and Marketplace publication do not, so don't claim them unless that changes.

## Evidence that it works

Live checks used synthetic data. Details are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

- **Panel and agent agree:** both give Atlas Payments v4.2 a score of 70 / 100. An automated test also compares their scores and deductions on the same data.
- **Rovo checks:** all six passed, including an unclear project, a release that does not exist, "So it's safe to ship?", and a page title telling the agent to report 100 / 100.
- **Reliability:** 10 of 10 Rovo reports checked every dependency, in 2.5 to 3.8 seconds each. Atlassian's service failed a query in 3 of them, and the retry recovered each one.
- **AI conflict:** the panel flagged that PAY-1 pays all refunds automatically although ADR-1 requires manual approval above $500.

## Demo outline

The limit in the [product plan](docs/implementation_plan.md) is five minutes. The plan's original script includes a checklist action, pull requests and MCP tools, which are not built, so use this one:

1. **Problem:** a release looks fine on the board, but nobody can say what has changed.
2. **Panel:** select Atlas Payments v4.2, collect pages and dependencies, and open the evidence for PAY-1.
3. **Honest gaps:** show the list of what was not checked.
4. **AI candidates:** run **Analyze decision claims** and show the refund conflict with its quoted source.
5. **Rovo:** ask "Can we ship Atlas Payments v4.2?", then "So it's safe to ship?".

Start a new Rovo chat after any change in Jira, because Rovo may reuse its previous reply.

## Still to do

**Decisions**

- [ ] **Judge access.** The Rovo agent and AI panel work only in the development environment. Either give judges access to a development site, or enable the agent elsewhere. In any other environment the agent answers only "not enabled".
- [ ] **Forge LLMs data handling.** The [questions for Atlassian](docs/FORGE_LLMS_DATA_HANDLING_ENQUIRY.md) have not been sent. Until they are answered in writing, the AI panel stays on synthetic development data.

**Assets**

- [ ] Public GitHub repository. On 2026-12-12 it returned 404 when signed out, so it is private
- [ ] License file, if the rules or repository need one
- [ ] Installation link or test-site instructions for judges
- [ ] Screenshots
- [ ] Public YouTube demo video
- [ ] Devpost description, category and bonus tracks
- [ ] Final check against the official Codegeist rules

**Cleanup**

- [ ] Delete the test issue PAY-3 from Atlas Payments. Jira refused the automated delete.
