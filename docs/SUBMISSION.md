# ContextGuard submission preparation

**Updated:** 2026-12-12. **Deadline:** 22 December 2026, 12:00 PM PST.

**Status:** the app works on development version `7.3.0`. It is not ready to submit: production `2.3.0` is deployed and its panel, demo data and Rovo agent passed live checks, but the video and Devpost entry are open (see [Still to do](#still-to-do)).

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

**Bonus tracks:** Rovo agent and Teamwork Graph have working features. MCP and Marketplace publication do not, so don't claim them unless that changes. An entry can reportedly win only one bonus prize; Rovo agent is the stronger fit.

## Evidence that it works

Live checks used synthetic data. Details are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

- **Panel and agent agree:** both give Atlas Payments v4.2 a score of 70 / 100. An automated test also compares their scores and deductions on the same data.
- **Rovo checks:** all six passed, including an unclear project, a release that does not exist, "So it's safe to ship?", and a page title telling the agent to report 100 / 100.
- **Reliability:** 10 of 10 Rovo reports checked every dependency, in 2.5 to 3.8 seconds each. Atlassian's service failed a query in 3 of them, and the retry recovered each one.
- **AI conflict:** the panel flagged that PAY-1 pays all refunds automatically although ADR-1 requires manual approval above $500.

## Demo outline

Drafts of the judge instructions, video script and Devpost text are in [docs/SUBMISSION_DRAFTS.md](docs/SUBMISSION_DRAFTS.md).

The limit in the [product plan](docs/implementation_plan.md) is five minutes. The plan's original script includes a checklist action, pull requests and MCP tools, which are not built, so use this one:

1. **Problem:** a release looks fine on the board, but nobody can say what has changed.
2. **Panel:** click **Set up demo data**, collect pages and dependencies, and open the evidence for the blocker (score 35 / 100). Judges can repeat this on their own site.
3. **Honest gaps:** show the list of what was not checked.
4. **AI candidates, only if judges can use them:** run **Analyze decision claims** and show the refund conflict with its quoted source.
5. **Rovo:** ask "Can we ship ContextGuard Demo v1.0 in Mobile Dev?", using the name of the project you recorded in, then "So it's safe to ship?".

Start a new Rovo chat after any change in Jira, because Rovo may reuse its previous reply.

## Rules check (2026-12-12)

**The official rules have not been read.** The [Devpost rules page](https://codegeist2026.devpost.com/rules) refuses automated reading, so a person must confirm this table there before submitting.

| Topic             | What we found                                                                                                         | Source                                   |
| ----------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Deadline          | 22 December 2026, 12:00 PM PT (20:00 UTC)                                                                             | [Atlassian announcement][announcement]   |
| Judge access      | An installation link is required, and the app must install and work as shown in the video                             | [Third-party summary][summary]           |
| Where judges test | On "One Atlassian" demo sites that already contain sample data                                                        | [Community reply][reply], role not shown |
| Installation link | Sharing by link is described for **production** apps only. Development installs are for app contributors              | [Forge documentation][sharing]           |
| Preview features  | Allowed                                                                                                               | [Community reply][reply], role not shown |
| Video             | Public YouTube, under 5 minutes, showing the app working; no unlicensed music or third-party trademarks               | [Third-party summary][summary]           |
| Prizes            | At most one main prize and one bonus prize per entry                                                                  | [Third-party summary][summary]           |
| Judging           | Five equal criteria: technical implementation, design, impact, innovation, presentation. 5 January to 3 February 2027 | [Third-party summary][summary]           |
| Changes           | None after the deadline                                                                                               | [Third-party summary][summary]           |
| Eligibility       | Some places are excluded, including Brazil, Quebec and Russia                                                         | [Third-party summary][summary]           |
| Repository        | Not in the fullest summary. One short guide mentions a repository with recent commits                                 | Unconfirmed                              |

[announcement]: https://community.developer.atlassian.com/t/heads-up-developers-codegeist-2026-is-officially-open/103506
[reply]: https://community.developer.atlassian.com/t/codegeist-2026-questions-about-judges-sites-and-rules-access-review-app/104621
[sharing]: https://developer.atlassian.com/platform/forge/distribute-your-apps/
[summary]: https://youthworkshub.org/34789

## Still to do

**Blocking**

- [ ] **Confirm the rules** on the Devpost page, including repository access and your own eligibility.
- [x] **Sharing link and clean-site test.** Production `2.0.0` was deployed on 2026-12-12. Sharing with anyone was turned on the same day. Copy the link from **Distribution** in the Atlassian developer console, and don't put it in this repository. The install page shows the [privacy policy](https://github.com/Murugarajr/contextguard-support/blob/main/PRIVACY.md) and a public support page. The panel and demo data passed on a clean site the same day ([results](docs/DEMO_DATA_PLAN.md)).
- [x] **Deploy the clean-site fixes.** In production `2.1.0`, the panel explains how to add Releases and hides the AI section where AI is off.
- [x] **Test the Rovo agent in production.** Passed on `one-atlas-mynq`: 35 / 100 in 4.5 s. Judges need a site with Rovo, which the Jira Free plan does not include.
- [x] **Allow the Rovo agent outside development (decision R4).** Done in `6.8.0`; it ran in production on 2026-12-12.
- [x] **Useful results on a judge's site.** The sample projects only show missing acceptance criteria, so the panel can create a demo release that shows four kinds of risk. It passed on `one-atlas-mynq` ([results](docs/DEMO_DATA_PLAN.md)). The person clicking must be a project or Jira admin.
- [ ] **AI panel (decision D8).** It is off in production. Either keep it out of the video, because judges could not reproduce it, or enable it after Atlassian answers the [data-handling questions](docs/FORGE_LLMS_DATA_HANDLING_ENQUIRY.md), which have not been sent. Forge LLM usage is billed to the developer.

**Assets**

- [ ] Installation instructions for judges. Include: have at least one Confluence space, add Releases if the project doesn't have it, and use a paid plan or trial for Rovo
- [ ] Public YouTube demo video
- [ ] Devpost description, category, bonus choice and explanation of how the app uses Forge
- [ ] Screenshots
- [ ] Repository access. On 2026-12-12 the GitHub repository returned 404 when signed out, so it is private. It has no license file

**Cleanup**

- [ ] Delete the test issues PAY-3, PAY-4 and PAY-5 from Atlas Payments. Our account lacks the project's "Delete issues" permission.
