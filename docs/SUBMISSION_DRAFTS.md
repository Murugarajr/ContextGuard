# Submission drafts

> **Drafts only.** Nothing here is published. Check them against the official rules first, because nobody on the project has read those yet. Keep the installation link out of this file.

## 1. Instructions for judges

**You need:** a Jira site where you are an admin, with a software project. Confluence with at least one space gives the full demo. Rovo is optional and is not part of Jira's Free plan.

**Install**

1. Open the installation link and choose your site.
2. Keep **Confluence** selected, review the permissions and select **Install**.

**Try the demo (about three minutes)**

1. Open a Jira software project and choose **ContextGuard** in its tabs. It may be under **More**.
2. Select **Set up demo data**. If ContextGuard says the project doesn't use releases, follow the steps it shows, then try again.
3. Choose a Confluence space, check the list and select **Create demo data**. This creates one release, five issues, a link and one page. Jira may notify people in the project.
4. The release opens at **70 / 100**. Select **Collect referenced Confluence pages**, then **Collect dependency readiness**.
5. Scroll up. The score is now **35 / 100**, with four deductions. If the dependency is missing, wait a few seconds and collect it again.
6. Open any evidence link to see the source.

**Ask Rovo**

1. Select **Ask Rovo** and switch the agent to **ContextGuard**.
2. Ask: `Can we ship ContextGuard Demo v1.0 in <your project name>?`
3. Then ask: `So it's safe to ship?`

**Remove the demo:** search Jira for `labels = contextguard-demo` and delete those issues. Then delete the release "ContextGuard Demo v1.0". In Confluence, delete only the page "[Superseded] ContextGuard demo: refund approval", not its space.

**Permissions:** ContextGuard reads Jira and Confluence as you. It uses write access only to create this demo, after you confirm. Its code never edits or deletes anything in Jira or Confluence.

## 2. Video script

Target: under three minutes. Record the production version in a new, empty project, so no colleague's name or work is visible. Your own name will show as the owner of the demo issues. Say only what the screen shows.

| Time      | On screen                                                           | Say                                                                                                                                                                                                                                       |
| --------- | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00–0:20 | The demo release in Jira, showing its issues                        | "This release looks normal on the board. But is it ready to ship? The answer is spread across Jira, Confluence and other teams' work, and it's easy to miss something."                                                                   |
| 0:20–0:35 | The ContextGuard panel, with the release selected: 70 / 100         | "ContextGuard is a Forge app that checks a release and shows its evidence. From Jira alone, this one scores 70 out of 100. There's a release blocker and an issue with no acceptance criteria."                                           |
| 0:35–1:00 | Select both **Collect** buttons, then scroll up: 35 / 100           | "Now I'll add the linked Confluence pages, and dependencies from Teamwork Graph. The score drops to 35. The fraud team's work, which this release depends on, isn't done. And one issue still follows a decision that has been replaced." |
| 1:00–1:25 | Open the evidence for the replaced decision, then return            | "Every finding says why it was raised, suggests a next step and links to the source. Here's the Confluence page, marked as superseded."                                                                                                   |
| 1:25–1:45 | The list of deductions, then **Unavailable evidence**               | "Fixed rules set the score, not an AI model, so the same evidence always gives the same result. ContextGuard also says what it couldn't check. Here, that's Bitbucket pull requests."                                                     |
| 1:45–2:20 | Rovo with ContextGuard selected. Ask whether the release can ship   | "You can ask the same question in Rovo. The ContextGuard agent uses the same rules, so it gives the same 35, with the main risks and links."                                                                                              |
| 2:20–2:35 | Ask "So it's safe to ship?"                                         | "It won't tell you a release is safe. That decision stays with the release owner."                                                                                                                                                        |
| 2:35–2:50 | Back to the panel, showing **Set up demo data** in an empty project | "You can try this on your own site. ContextGuard creates this sample release for you, after showing you everything it will add. That's ContextGuard."                                                                                     |

**Before recording**

- Create the demo data, and have a second empty project ready for the last shot.
- Start a new Rovo chat, and ask the question once beforehand to check the answer.
- Hide bookmarks, other tabs, notifications and email addresses. Never show the installation link.
- Don't show the AI section. It is off in production, so judges can't use it.
- Trim waiting time, but don't change any result.

## 3. Devpost entry

**Name:** ContextGuard

**Tagline:** Know what could stop a Jira release before you ship it, with evidence for every risk.

**Category:** Software teams. **Bonus:** Rovo agent. Confirm both against the options on the form.

### Inspiration

[Write this yourself, in two or three sentences. Describe a real release problem you have seen. Don't invent one.]

### What it does

A release can look finished in Jira while an important decision has changed, another team's work isn't ready, or a requirement was never written down.

ContextGuard checks a Jira release and the evidence around it, then gives a score out of 100. It looks for:

- unresolved release blockers
- unfinished work outside the release that it depends on
- issues that follow a replaced decision, or one that changed after work began
- missing acceptance criteria and outdated requirement pages

Every finding explains itself, suggests a next step and links to the source. ContextGuard also lists what it could not check, so missing evidence never looks like a pass.

People can use it in a Jira project or ask the ContextGuard agent in Rovo. Both use the same rules and give the same score for the same evidence.

### How we built it

ContextGuard runs on Atlassian Forge and is written in TypeScript, with a React panel in Jira.

- **Jira and Confluence:** it reads releases, issues and linked pages as the signed-in user, so people only see what they already have access to.
- **Teamwork Graph:** it finds work outside the release that blocks it.
- **Rovo agent:** one read-only action returns the finished report. The agent is told to pass it on unchanged.
- **Forge storage:** saved snapshots let people compare a release over time. They leave out names, descriptions and comments.

Fixed rules in code set the score. No AI model can change it.

### Challenges we ran into

- **Unreliable lookups:** Teamwork Graph queries sometimes failed. ContextGuard now retries a failed query once, and reports the check as not done if it fails again.
- **Keeping the agent honest:** page titles are written by people and could contain instructions for an AI. We clean them before they reach the agent, and tested a title that told it to report 100 / 100. It didn't.
- **Testing on a new site:** our first clean install stopped because the project had no releases. ContextGuard now explains how to fix that.

### Accomplishments that we're proud of

- The Jira panel and the Rovo agent give the same score because they share the same rules.
- ContextGuard says what it does not know.
- Judges can create a complete example in their own site in a few clicks.

### What we learned

[Write this yourself. One possible point: showing what was not checked is as useful as showing what was.]

### What's next

- Check pull requests in Bitbucket.
- Group repeated findings on large releases.
- Offer AI suggestions for conflicts between decisions and issues. This works in development, but stays off until Atlassian confirms how it handles the data.

### Built with

Atlassian Forge, Jira, Confluence, Rovo, Teamwork Graph, TypeScript, React, Vite, Vitest

## Check before publishing

- [ ] Read the official rules and adjust the video length, category, bonus and instructions.
- [x] Deploy the clearer message for a rejected Confluence page (production `2.3.0`).
- [ ] Follow the judge instructions once more, word for word, on a clean site.
- [ ] Fill in both sections marked in square brackets.
- [ ] Confirm that every claim still matches the version judges will install.
