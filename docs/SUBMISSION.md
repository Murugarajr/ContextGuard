# ContextGuard submission preparation

**Updated:** 2026-12-14. **Deadline:** 22 December 2026, 12:00 PM PST.

**Status:** the app works on development version `7.6.0`. It is not ready to submit: production `2.4.0` is deployed and its panel passed the 35 to 60 check, but the video and Devpost entry are open (see [Still to do](#still-to-do)).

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
| Teamwork Graph   | "Blocked by" dependencies outside the release                                           | Working, checked 14 Dec     |
| Rovo agent       | Answers release-readiness questions with the same score, risks and links as the panel   | Working, development        |
| Forge LLMs       | Suggests possible conflicts between decision pages and issues, using Claude Haiku 5.5   | Development only, see below |
| MCP tools        | Offers the existing read-only report to MCP clients                                     | Working in Rovo Studio      |
| Bitbucket        | None; every assessment says pull requests were not checked                              | Not built                   |

**Bonus prizes:** enter Best Agents and Teamwork Graph. Teamwork Graph failed on Atlassian's side on 13 December and was working again on 14 December, when production scored the demo 35 / 100 without the Jira backup. Run the full check once more on the day you submit. MCP works in Rovo Studio but has not been tested from an outside client.

## Evidence that it works

Live checks used synthetic data. Details are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

- **Panel and agent agree:** both give Atlas Payments v4.2 a score of 70 / 100. An automated test also compares their scores and deductions on the same data.
- **Rovo checks:** all six passed, including an unclear project, a release that does not exist, "So it's safe to ship?", and a page title telling the agent to report 100 / 100.
- **Reliability:** 10 of 10 Rovo reports checked every dependency, in 2.5 to 3.8 seconds each. Atlassian's service failed a query in 3 of them, and the retry recovered each one.
- **AI conflict:** the panel flagged that PAY-1 pays all refunds automatically although ADR-1 requires manual approval above $500.

## Demo outline

Drafts of the judge instructions, video script and Devpost text are in [docs/SUBMISSION_DRAFTS.md](SUBMISSION_DRAFTS.md).

The limit in the [product plan](implementation_plan.md) is five minutes. The plan's original script includes a checklist action, pull requests and MCP tools, which are not built, so use this one:

1. **Problem:** a release looks fine on the board, but nobody can say what has changed.
2. **Panel:** click **Set up demo data**, collect pages and dependencies, and open the evidence for the blocker (score 35 / 100). Judges can repeat this on their own site.
3. **Honest gaps:** show the list of what was not checked.
4. **AI candidates, only if judges can use them:** run **Analyze decision claims** and show the refund conflict with its quoted source.
5. **Rovo:** ask "Can we ship ContextGuard Demo v1.0 in Mobile Dev?", using the name of the project you recorded in, then "So it's safe to ship?".

Start a new Rovo chat after any change in Jira, because Rovo may reuse its previous reply.

## Rules check (2026-12-13)

Checked against the [official rules](https://codegeist2026.devpost.com/rules), pasted by the user on 2026-12-13. They can change, so check the page again before submitting.

| Topic             | Official rule                                                                                                                  | ContextGuard                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Deadline          | 22 December 2026, 12:00 PM Pacific Time. No changes to the submission after that                                               | Aim for 20 December                                                                                        |
| Project           | A Forge app that uses at least one Atlassian product or capability                                                             | Met                                                                                                        |
| New or existing   | New, or updated after the submission period opened on 27 October 2026                                                          | The first commit is dated 4 November 2026                                                                  |
| Installation link | Required. The app must install in a judge's test environment and work as shown in the video and text                           | Link created; install, panel and demo passed on a clean site                                               |
| Instructions      | Must cover every configuration step                                                                                            | [Drafted](SUBMISSION_DRAFTS.md)                                                                            |
| Video             | Public on YouTube, under 5 minutes, showing the app working. No third-party trademarks or copyrighted music without permission | [Script drafted](SUBMISSION_DRAFTS.md), under 3 minutes                                                    |
| Category          | Software Teams, Business Teams or Specialized Industries                                                                       | Apps for Software Teams                                                                                    |
| Bonus prizes      | Select the ones that apply, with any write-up. A submission can win at most one grand prize and one bonus prize                | Best Agents (`rovo:agent`) and Teamwork Graph. MCP: works in Rovo Studio, no outside client tested         |
| Marketplace bonus | Published, or submitted for listing                                                                                            | Not entered: Atlassian's console says an app submitted for listing can't be shared by installation link    |
| Source code       | The rules don't ask for a repository. Check the submission form too                                                            | Repository stays private                                                                                   |
| Language          | English, or with an English translation                                                                                        | Met                                                                                                        |
| Judging           | Technical implementation, design, impact, innovation and presentation, weighted equally. 5 January to 3 February 2027          | Judges look for more than "a single hardcoded demo path", so the video should show the score react to Jira |
| Ownership         | Original work, owned only by the entrant. Teams and organizations must name one representative                                 | Confirmed by the entrant on 2026-12-13                                                                     |
| Eligibility       | Age, place of residence, and no conflict of interest with Atlassian, Devpost or a judge                                        | Confirmed by the entrant on 2026-12-13                                                                     |

**Keep the app stable from the deadline until the winners are announced, around 15 February 2027.** Don't deploy to production, regenerate the link, turn sharing off or remove the demo data button in that time unless something is broken.

## Still to do

**Blocking**

- [x] **Check the rules.** Done on 2026-12-13 from the official text.
- [x] **Confirm eligibility and ownership.** The entrant confirmed both on 2026-12-13.
- [x] **Sharing link and clean-site test.** Production `2.0.0` was deployed on 2026-12-12. Sharing with anyone was turned on the same day. Copy the link from **Distribution** in the Atlassian developer console, and don't put it in this repository. The install page shows the [privacy policy](https://github.com/Murugarajr/contextguard-support/blob/main/PRIVACY.md) and a public support page. The panel and demo data passed on a clean site the same day ([results](DEMO_DATA_PLAN.md)).
- [x] **Deploy the clean-site fixes.** In production `2.1.0`, the panel explains how to add Releases and hides the AI section where AI is off.
- [x] **Test the Rovo agent in production.** Passed on `one-atlas-mynq`: 35 / 100 in 4.5 s. Judges need a site with Rovo, which the Jira Free plan does not include.
- [x] **Allow the Rovo agent outside development (decision R4).** Done in `6.8.0`; it ran in production on 2026-12-12.
- [x] **Useful results on a judge's site.** The sample projects only show missing acceptance criteria, so the panel can create a demo release that shows four kinds of risk. It passed on `one-atlas-mynq` ([results](DEMO_DATA_PLAN.md)). The person clicking must be a project or Jira admin.
- [ ] **AI panel (decision D8).** It is off in production. Either keep it out of the video, because judges could not reproduce it, or enable it after Atlassian answers the [data-handling questions](FORGE_LLMS_DATA_HANDLING_ENQUIRY.md), which have not been sent. Forge LLM usage is billed to the developer.

**Assets**

- [ ] Installation instructions for judges. Include: have at least one Confluence space, add Releases if the project doesn't have it, and use a paid plan or trial for Rovo
- [ ] Public YouTube demo video
- [ ] Devpost description, category, bonus choice and explanation of how the app uses Forge
- [ ] Screenshots
- [ ] Repository access. On 2026-12-12 the GitHub repository returned 404 when signed out, so it is private. It has no license file

**Cleanup**

- [ ] Delete the test issues PAY-3, PAY-4 and PAY-5 from Atlas Payments. Our account lacks the project's "Delete issues" permission.
