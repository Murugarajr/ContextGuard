# Demo data button (plan)

**Status 2026-12-12:** approved as recommended (B1 to B5). The timing test passed (section 7). Version 7.0.0 is deployed to development and the main live checks passed on `one-atlas-mynq` (below).

## 1. Goal

Someone who installs ContextGuard on a fresh site can click one button and see a release with a blocker, an unready dependency and an outdated decision.

**Why:** on Atlassian's sample projects, every risk ContextGuard found was "missing acceptance criteria". Judges reportedly test on sites like that, so they would miss the features that set it apart.

**Done when:** on a site without our test data, one click creates the release, and both the panel and Rovo score it **35 / 100** with the four findings in section 2.

## 2. What the button creates

Everything goes into the Jira project the user has open and one Confluence space they choose. Every name says it is a demo, and every issue has the label `contextguard-demo`.

| Item                                                   | Where            | Finding                                | Points |
| ------------------------------------------------------ | ---------------- | -------------------------------------- | ------ |
| Release "ContextGuard Demo v1.0"                       | Jira             | None                                   |        |
| Issue 1: labelled `release-blocker`                    | In the release   | Unresolved release blocker             | −25    |
| Issue 2: blocked by issue 5                            | In the release   | Dependency not done                    | −20    |
| Issue 3: links to the decision page                    | In the release   | Superseded decision                    | −15    |
| Issue 4: no acceptance criteria                        | In the release   | Missing acceptance criteria            | −5     |
| Issue 5: work owned by "another team"                  | Outside release  | None; it is the dependency for issue 2 |        |
| Page "[Superseded] ContextGuard demo: refund approval" | Confluence space | None; it is the evidence for issue 3   |        |

Issues 1 to 3 include acceptance criteria, so each shows one problem only. All text is fictional and fixed in code.

**If time allows:** a second page edited after its issue moved to In Progress, to show "changed after work began" (−10). It needs a workflow transition, which varies by project.

## 3. How it works

1. The button is in the ContextGuard panel. It is not available to Rovo, so the agent stays read-only.
2. The user picks a Confluence space. A confirmation lists each item and where it will go. Nothing is created until they confirm.
3. ContextGuard checks first: the user's Jira permissions, the project's issue type and required fields, and that no demo release exists already.
4. It creates the page, the release, the issues and then the link, all as the signed-in user. The page comes first because it is the most likely step to be refused, and stopping there leaves nothing behind.
5. It opens the new release and lists everything it made, with links.

If a step fails, it stops and lists what was already created. It does not repeat a write that may have succeeded, because that could create duplicates. The one retry is for the first issue: if Jira clearly refuses to assign it to the user, it is created without an assignee.

Without Confluence, or if the user chooses not to add a page, it continues without issue 3's page and says which finding will be missing (score 50). If Confluence refuses the page, nothing has been created and the user can start again.

## 4. Permissions

ContextGuard only reads Jira and Confluence today. The button needs five more scopes:

| Scope                        | Why                                     |
| ---------------------------- | --------------------------------------- |
| `write:jira-work`            | Create the issues and the blocking link |
| `write:project-version:jira` | Create the release                      |
| `read:project-version:jira`  | Required with the scope above           |
| `write:page:confluence`      | Create the decision page                |
| `read:space:confluence`      | List the spaces the user can choose     |

- **Admins must approve it.** Forge lint accepts these scopes and marks the change as a major version. Both current sites need to approve the upgrade. A new install approves everything once.
- **These scopes are broader than the button.** `write:jira-work` also allows editing and deleting issues. Our code will contain only the create calls listed above, and a test checks that.
- **The user must be a project admin or a Jira admin,** because Jira requires one of those to create a release. The button checks for either and explains this if they have neither.

## 5. Removing the demo data

There is no delete button. Deleting needs two more scopes, and some projects limit who can delete issues: Jira refused our own delete of PAY-3. Instead, the panel keeps a short "How to remove the demo data" note with the search `labels = contextguard-demo`, plus the release and page to delete.

## 6. Risks

| Risk                                                       | Response                                                                                                                                                        |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Teamwork Graph may show a new link late                    | Measured at under 3 seconds, twice. If it is ever slower, the dependency is listed as not checked, the score is 55, and the panel says to collect again shortly |
| A project may have required fields or lack the needed ones | Check before creating anything, and name the field that stops it                                                                                                |
| Judges may not be project or Jira admins                   | Unconfirmed for their sites. On `one-atlas-mynq` our account is a Jira admin, and a project admin in 4 of 6 software projects                                   |
| Write access weakens the "read only" message               | The README says exactly what is written and when. The agent stays read-only                                                                                     |
| It takes time from the video and the entry                 | The cut-off in section 7                                                                                                                                        |

**Fallback: a built-in sample release.** The panel would run the same rules on fictional evidence stored in the app. It needs no new permissions or cleanup and works on any site. Its evidence links would not open real issues, and it would not show ContextGuard reading live data.

## 7. Schedule

| Date       | Step                                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 13 Dec     | Decisions. Then a trial on `one-atlas-mynq`: create one link by hand and time how long Teamwork Graph takes to show it         |
| 14–15 Dec  | Build the button and tests. `npm run check` and Forge lint pass                                                                |
| 16 Dec     | Deploy to development, approve the new scopes, run the live checks                                                             |
| **16 Dec** | **Cut-off: if the live checks have not passed by the end of the day, switch to the fallback**                                  |
| 17 Dec     | Deploy to production (`2.0.0`) and create the installation link (both done 12 Dec), then test it on a clean site (done 12 Dec) |
| 18–19 Dec  | Record the video and take screenshots                                                                                          |
| 20–21 Dec  | Finish and submit the entry, a day before the deadline                                                                         |

Each deploy, permission approval and write to a live site needs your approval first.

### Timing test (`one-atlas-mynq`, 2026-12-12)

Two temporary issues were created outside the v4.2 release, PAY-4 blocked by PAY-5, and the app's own dependency query was repeated until the change appeared.

| Change                  | Time until Teamwork Graph showed it               |
| ----------------------- | ------------------------------------------------- |
| Link added              | 2.9 s and 1.6 s                                   |
| Blocking issue set Done | 0.4 s                                             |
| Link removed            | 4.7 s once; still shown after 60 s the other time |

New links appear fast enough for the button. A third link timing (0.4 s) was discarded because the old link was still showing. The slow removal affects ContextGuard in general: it can report a dependency for a minute or more after its link is removed.

**Live checks:** a clean run scores 35 in the panel and in Rovo; a second click creates nothing; cancelling creates nothing; a user without permission gets a clear message; a site without Confluence still works; every created item carries the demo name or label.

### Live checks (`7.0.0`, `one-atlas-mynq`, Mobile Dev, 2026-12-12)

| Check                                     | Result                                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------- |
| One click creates everything              | Pass. Release, MOBL-58 to MOBL-62, one link and one page in the Mobile Development space           |
| Panel score                               | Pass. 70 at first, then 35 after both **Collect** buttons; the dependency was found the first time |
| Rovo score                                | Pass. 35, with the same four findings, in 3.5 s                                                    |
| Second click                              | Pass. Offered the existing release; a Jira search confirmed nothing was added                      |
| Every item carries the demo name or label | Pass                                                                                               |
| Cancel, no permission, and no Confluence  | Not checked live. Covered by automated tests                                                       |
| A clean site without our test data        | Pass on production `2.0.0` (below)                                                                 |

### Clean site (production `2.0.0`, `anh-the`, Jira Free plan, 2026-12-12)

The user installed the app from the installation link and ran the demo. Jira and Confluence both connected, all seven items were created, and the panel scored 35 with the same four findings. It also showed three problems:

1. **The demo was blocked at first with "Fix versions is not available".** A new project may not have Jira's Releases feature. Adding it fixed this: **+** in the project's tabs, **Releases**, **Add to navigation**. Production `2.1.0` explains these steps in the panel.
2. **The AI section showed a button that cannot work in production.** The backend refuses before reading or sending anything, so no data was at risk. Production `2.1.0` hides the section where AI is off, checked live on `one-atlas-mynq`.
3. **There was no Rovo.** Atlassian says the [Free plan does not include it](https://www.atlassian.com/software/jira/pricing). The production agent was tested on `one-atlas-mynq` instead: 35, with the same four findings, in 4.5 s. Three dependency queries failed at first and recovered on the automatic retry.

In Mobile Dev, Jira gave the demo issues to the project's default assignee, so a colleague can be assigned demo work. Development `7.2.0` and production `2.2.0` assign them to the person who clicks the button.

**Second run (production `2.2.0`, `anh-the`, 2026-12-13):** the user started again in a new project without Releases. The panel's message got them past it in about 30 seconds. Confluence then rejected the page twice, probably because the first demo page was still in that space; nothing was created. With another space, the demo was created and scored 35. The four release issues shown in the panel were assigned to the user; in the first run they were unassigned. Replacing a different default assignee has not been checked live. The following version explains a rejected page and adds **Try again**; only automated tests cover that message.

## 8. Decisions

| #   | Question                                          | Recommendation                                                                                               |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| B1  | Add the five scopes, including write access?      | **Yes, for the competition build.** Real data with working links is stronger evidence than a built-in sample |
| B2  | Include the Confluence page?                      | **Yes.** Decision drift is what sets ContextGuard apart. Leaving it out would save two scopes                |
| B3  | Leave out a delete button?                        | **Yes.** It avoids two more scopes and a risky feature                                                       |
| B4  | Use the built-in sample as the fallback?          | **Yes.** It is safer than asking judges to create data by hand                                               |
| B5  | Remove the button and write scopes after judging? | **Yes, before any public release.** Keep them during judging, when changes are reportedly not allowed        |

Scopes and permissions were read on 2026-12-12 from Atlassian's published API descriptions for [Jira](https://developer.atlassian.com/cloud/jira/platform/swagger-v3.v3.json) and [Confluence](https://dac-static.atlassian.com/cloud/confluence/openapi-v2.v3.json).
