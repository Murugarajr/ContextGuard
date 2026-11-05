# Jira root landing redirect: investigation and support draft

Prepared: 2026-11-04. Status: **draft only; not submitted**. No tenant changes or authenticated API requests were made by the assistant. Site observations below come from the user's signed-in browser checks; the assistant has no connected authenticated browser.

Investigation closed at the user's request as: **“Navigation workaround verified; root/default-home redirect unresolved.”** The support request below remains an unsubmitted draft. Historical bug reports are related references only, not a confirmed diagnosis for this site. Do not submit the draft automatically or continue remediation under this investigation.

## Verified observations reported by the user

| Check                     | Observed result                                                                                                                                                       |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site                      | `contextguard-dev.atlassian.net`                                                                                                                                      |
| Site root                 | Opens `/secure/WelcomeToSD.jspa?decorator=jsd-onboarding`                                                                                                             |
| `/secure/MyJiraHome.jspa` | Opens the same JSM onboarding URL                                                                                                                                     |
| `/jira/your-work`         | Reaches `/jira/for-you?tab=workedon` successfully                                                                                                                     |
| Personal Jira homepage    | **For you**                                                                                                                                                           |
| Site landing app          | **Jira**; inspected in the Update landing app dialog without changing the selection or clicking Update                                                                |
| Provisioned apps          | Jira and Confluence, as reported by the user                                                                                                                          |
| User permission           | **Administer Jira**, as reported/previously checked by the user                                                                                                       |
| Working resources         | Company-managed software project **Atlas Payments (PAY)**, board **1**, and ContextGuard's existing Forge **development** installation work through their direct URLs |

The current settings do not show an obvious personal-homepage or landing-app selection error. HTTP redirect status codes, intermediate hops, and response headers have not been captured; the final browser destinations above must not be presented as a verified HTTP 302 chain.

## Public documentation and its limits

- **Documented navigation bypass:** Atlassian lists `/jira/your-work` as a Jira/JSM entry URL. An Atlassian employee also recommended it in a report containing this exact `WelcomeToSD.jspa?decorator=jsd-onboarding` URL. The user has now confirmed it works here. This bypasses the affected entry routes; it does not clear onboarding state. [Official Cloud navigation guidance](https://www.atlassian.com/migration/plan/cloud-adoption-guide/user-setup), [exact-URL support discussion](https://community.atlassian.com/forums/discussion/1400235/i-cannot-create-a-new-service-desk-project).
- **Historical migration-specific cause:** [JRACLOUD-79450, formerly MIG-89](https://jira.atlassian.com/browse/MIG-89?attachmentOrder=asc), describes home-route onboarding after a Cloud import without a JSM project. It is closed as **Timed out**, not Fixed. Its workaround creates a service-desk project, optionally deleting it later; that is outside the user's constraints and was not attempted. No import history, matching avatar error, or applicability to this tenant has been established.
- **Historical onboarding-loop bug:** [JSDCLOUD-1872](https://jira.atlassian.com/browse/JSDCLOUD-1872) is a 2015 issue marked **Fixed**. Its Cloud workaround temporarily changes Service Desk Agents group membership. That changes permissions and is outside scope. Its server plugin/module instructions are not a Cloud remedy. Similar symptoms do not identify this as the current bug.
- **Generic onboarding internals are not a supported reset recipe:** [Atlassian's onboarding explanation](https://support.atlassian.com/jira/kb/how-the-user-onboarding-process-works/) discusses Jira 6.4-era onboarding, a different welcome route, and user properties, with a customization-support caveat. It does not establish a supported current JSM Cloud reset for this specific route. No property writes, guessed skip endpoints/query parameters, or module changes were attempted.

**Research conclusion:** A documented, non-destructive navigation bypass exists and works: use the current site's `/jira/your-work` URL or the working PAY/board URLs. No current, documented self-service Cloud procedure was found that clears this exact onboarding state while preserving the user's boundaries. This is a statement about the researched public documentation, not proof that Atlassian has no internal supported remediation. Whether a supported Skip action exists for this tenant remains unverified; no onboarding action was invoked.

## Hypotheses and remaining uncertainty

- The contrast between working modern navigation and affected root/legacy-home routes is consistent with the default-home resolver prioritizing incomplete or stale JSM onboarding before the personal For you destination. This is an inference, not a verified backend cause.
- It is not established whether the state is user-specific, tenant-wide, an active product defect, or related to provisioning/import history. The historical issues are investigation leads, not confirmed matches.
- Current JSM subscription/access details, service-project inventory, internal onboarding flags, browser/version effects, redirect response codes, and request IDs were not independently checked. Do not infer a particular missing flag or licensing problem from the final URL.

No change to homepage settings, subscriptions, permissions, PAY data, or the Forge installation is indicated by the evidence collected so far.

## Ready-to-submit support request

**Subject:** Jira Cloud root and MyJiraHome route enter JSM onboarding despite working For you homepage — contextguard-dev.atlassian.net

Hello Atlassian Support,

Please investigate the default landing/home routing and JSM onboarding state on **contextguard-dev.atlassian.net**. We want to use our existing Jira software project without creating a service-management space to complete onboarding.

**Environment and observed settings**

- Jira and Confluence are provisioned.
- The affected account has Administer Jira.
- Personal Jira homepage is **For you**.
- Site landing app is **Jira**, confirmed in Atlassian Administration's Update landing app dialog. No selection was changed and Update was not clicked.
- Existing company-managed software project **Atlas Payments (PAY)**, board **1**, and the installed ContextGuard Forge development app work through direct URLs.

**Reproduction steps, using the same signed-in account**

1. Open `https://contextguard-dev.atlassian.net/`.
2. Observe the final URL: `https://contextguard-dev.atlassian.net/secure/WelcomeToSD.jspa?decorator=jsd-onboarding`.
3. Open `https://contextguard-dev.atlassian.net/secure/MyJiraHome.jspa`. It reaches the same onboarding URL.
4. Open `https://contextguard-dev.atlassian.net/jira/your-work`. This works and reaches `/jira/for-you?tab=workedon`.
5. Inspect personal homepage and site landing-app settings: they remain **For you** and **Jira**, respectively.

**Expected:** The root/default-home route reaches a usable Jira homepage consistent with For you, without requiring a service-management space.

**Actual/impact:** Root and legacy-home navigation enter JSM onboarding. Direct modern navigation and existing PAY resources work, so this is a landing-route problem rather than a complete Jira outage. Network status codes and intermediate redirect hops have not yet been recorded.

**Request**

- Identify whether user or tenant JSM onboarding state is overriding the configured homepage, or whether this is a home-routing defect.
- Confirm a supported way to skip/complete/clear only the unwanted onboarding state **without creating or deleting a service-management space**.
- If internal remediation is available, describe its exact scope and impact before applying it. Please do not change app subscriptions, permissions, homepage settings, PAY data, or the Forge installation.
- Please assess whether this resembles **JRACLOUD-79450/MIG-89** or **JSDCLOUD-1872**, or a current equivalent. We are not asserting either historical cause, and migration/import history is unconfirmed.
- We have not attempted the historical project-creation or group-membership workarounds and do not authorize those changes. If there is no supported repair within these constraints, please confirm that and advise on the supported navigation bypass.

Thank you.

## Optional diagnostic attachments for the private support case

- Screenshots of the final onboarding URL, working For you page, personal homepage selection, and unchanged landing-app dialog.
- Browser/version and a fresh reproduction time with timezone; neither has been supplied for this investigation.
- A minimal network summary of document request paths, status codes, redirect Location paths, failing request errors, and any request/trace IDs. Keep credentials and cookies out of the summary; no raw session-bearing capture is needed for this draft.

If the user later chooses to submit it, the draft can be used through [Atlassian Support](https://support.atlassian.com/contact/) with the site's existing support access. The investigation is closed; the draft has not been sent. Preparing or retaining it authorizes no submission or site changes. Do not create a service-management space, change group membership, remove apps, or modify subscriptions, permissions, homepage settings, PAY data, or the Forge installation.
