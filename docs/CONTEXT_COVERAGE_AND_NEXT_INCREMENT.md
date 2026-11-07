# ContextGuard: coverage gaps and explicit-description references

Updated: 2026-11-05. Forge deployed **2.3.0**, exit 0, after separate approval. In addition to the pre-edit no-reference baseline, actual post-edit screenshots now show **one PAY-1 reference to page 229702**, PAY-2 with **zero references**, and the retained blocker/control result, collected **05/11/2026, 10:29:07**. Source/basis/time, occurrence count and target-content/classification disclaimer rendering are observed for this single-reference case. Navigation, multiple-reference selection, other evidence branches and expanded failure behavior remain live-unverified. See [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md#post-edit-screenshot-observations--2026-11-05-collected-102907) for the precise evidence/limits. This is not comprehensive validation.

## Preserved live evidence and investigation closure

- The user's 2.2.0 report verifies one critical PAY-1 finding and its content/evidence rendering, with PAY-2 as the live-observed nonmatching control.
- **View blocker evidence for PAY-1** opened the correct issue: manually verified for that control only.
- **Refresh issues** updated collection time to **04/11/2026, 16:22:57**, retaining exactly one critical PAY-1 finding: manually verified success path. No timezone or raw API timestamp is inferred.
- **The initial single-page blocker-rule happy path is complete, not comprehensive live validation.** Raw API parity, missing evidence, multi-page retrieval, and refresh failure/stale-evidence scenarios remain unverified live.
- Landing investigation closed as **“Navigation workaround verified; root/default-home redirect unresolved.”** The [support draft](ATLASSIAN_SUPPORT_LANDING_REDIRECT.md) remains unsubmitted. Historical bugs are related references only, not a confirmed diagnosis.

## Reliability review after local implementation

All automated Jira and Forge bridge requests use mocks. Local tests do not extend live verification.

| Area                             | Local coverage now                                                                                                                                                                                                                                                                                                                                        | Remaining gaps                                                                                                                                                                                                                                                  |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Raw API field parity             | Client tests assert invoking-user search and the preserved fields plus description. Normalizer tests cover knowledge states, identity, evidence and collection time. PAY-style version/Task regression includes synthetic description evidence.                                                                                                           | **Unverified live.** No raw Forge search response captured. A direct issue GET/UI comparison establishes observed agreement, not exact transport parity or simultaneous consistency.                                                                            |
| Missing/malformed evidence       | Existing normalization/rule tests remain. New App tests replace a displayed finding with not-evaluated after a duplicate page returns unavailable labels and after refresh returns unavailable/malformed resolution. Description tests distinguish unavailable, empty and partial evidence.                                                               | **Unverified live.** Bounded structural extraction is not complete ADF schema validation. Do not change PAY or permissions to manufacture a live case.                                                                                                          |
| Multi-page retrieval             | Existing cursor/immediate repeated-token rejection, deduplication, collection-window and selection-race cases remain. New App tests replace old references with unavailable duplicate evidence. New hook tests reject late pagination success/failure after a newer same-release refresh succeeds or fails.                                               | **Unverified live.** Longer cursor cycles and changing membership/permissions across pages lack explicit tests. Later retrieval wins without content-version comparison. No atomic snapshot; appending pages cannot discover removal of previously seen issues. |
| Refresh failure / stale evidence | New App tests cover upstream/rate-limit/bridge refresh failures with a prior finding, hidden old evidence/times during loading/failure, and recovery. Hook tests cover overlapping same-release refreshes and late initial responses. Failed continuation explicitly labels retained evidence as previously collected/partial without changing its times. | **Unverified live.** No timeout/cancellation policy, age/expiry model, automatic invalidation, reconciliation guarantee or exhaustive request-interleaving coverage. Existing request guards passed the new cases; they were not redesigned.                    |

Read-only comparison endpoints, **not executed by the assistant**:

- `https://contextguard-dev.atlassian.net/rest/api/3/issue/PAY-1?fields=labels,resolution,status,summary,issuetype,assignee,updated,description`
- The same path with `PAY-2`.

If later requested, use the user's signed-in browser and record observation times. No saved API token, app-scope change, data edit or permission change is needed for that browser read. Differences between observation times or search-index lag are not automatically normalization defects.

### Freshness and coverage

Jira enhanced search can lag recent changes. The app does not send `reconcileIssues`. Collection time records a successful retrieval, **not a guarantee of Jira index freshness**; the UI now says so. [Official search reference](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/#api-rest-api-3-search-jql-post).

Full refresh hides the previous issues/findings/references, then replaces them or displays an error. Failed continuation retains previous partial evidence and original collection times with an explicit warning. Neither failed request advances collection times. Multi-page results remain an observation window over retrieved visible issues, not all release/project work or a persisted snapshot.

## Roadmap alignment and scope difference

The authoritative [implementation plan](implementation_plan.md) calls for Jira descriptions/explicit links (7.1), Confluence context (7.2), deterministic issue/page matching (9.4), and a grouped relationship UI (12.1). Its full DecisionRecord needs page content, version, status, owners/approvers and claims; Phase 4 compares claims for drift. The [implementation prompt](codex_implementation_prompt.md) repeats the broader multi-source requirements. README, DECISIONS and SUBMISSION were inspected during planning; SUBMISSION describes an older foundation snapshot and does not establish current/live coverage.

**Scope difference:** this slice supplies only the observed hyperlink edge. It neither completes Phase 2/4 nor supplies decision context. A URL or link text does not establish a decision/requirement classification, page content/version, approval, implementation/dependency relationship, readiness or drift. Confluence provisioning alone does not authorize app reads.

## Approved slice and local behavior

- **Problem/example:** A reviewer sees an issue and wants the context it explicitly points to. A fixture description containing a supported hyperlink produces **issue → references → page**, with Jira evidence/time. This does not claim PAY currently contains such a link or that its target exists.
- **Source/semantics:** Add description to the existing search. Extract ADF text link marks (`attrs.href`) and inline cards (`attrs.url`) only. **References** means exactly **“This hyperlink appears in the collected issue description.”** No target content is fetched. Link text is source-authored provenance, never a verified page title.
- **Targets:** HTTPS absolute URLs on the current site or local relative paths, limited to `/wiki/spaces/<space>/pages/<positive numeric ID>/...` and `/wiki/pages/viewpage.action?pageId=<positive numeric ID>`. Reject unsafe URLs, credentials, controls, ambiguous IDs and other origins. Short/share links, blog posts, data-only cards and other target forms are excluded with counts/reasons, without resolving them.
- **Model:** Typed description availability/coverage/reasons, references, source issue ID/key/link/time, literal relationship/basis, and per-occurrence original hyperlink, ADF path and optional source-authored text. Equivalent targets merge by page ID within one source issue after site scoping; separate issues retain independent provenance. Full descriptions are not returned or persisted.
- **UI:** References stay in existing issue details. One candidate is shown directly; several show the total and require a transient selection, with every supported candidate selectable. Show source, target navigation, basis, occurrence count/time, **target content uncollected; classification unverified; page access unverified**. Replacing evidence or changing releases clears removed choices.
- **Bounds:** **1,000 inspected document elements** (including marks), nesting depth **24**, **200 hyperlink occurrences**. Limits appear in the UI. Truncation, malformed fragments or unknown nodes produce partial extraction; known extracted links remain usable. This is a bounded structural extractor, not a complete ADF validator.

### Evidence distinctions

| Evidence                                                   | Representation                                                                                                                                     |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explicit null or valid empty/no-supported-link description | Available; zero supported references in collected/inspected content, with source/time. No claim that no decisions exist.                           |
| Absent description                                         | Unavailable/missing, never known empty.                                                                                                            |
| Invalid description root                                   | Unavailable/malformed, never known empty.                                                                                                          |
| Malformed fragments, unknown nodes or traversal limits     | Available partial extraction with retained references/reasons. Zero in inspected content does not establish zero in uninspected content.           |
| Unsupported/unsafe links                                   | Available collection with exclusions. **Unsupported links alone do not mean collection failure or partial traversal.**                             |
| Unavailable/invalid site context                           | Collection retained; same-site target selection/navigation unavailable. Known zero-candidate results do not need site context.                     |
| More issue pages or failed continuation                    | Visible-issue scope remains partial. Continuation failure is an error with previous evidence explicitly labelled. No release-wide reference count. |

### Access and data requirements

Keep **read:jira-work only**, existing `api.asUser()`, Forge-context project, Browse Projects, release-membership and issue-security checks. A search field adds no endpoint or scope. [Jira search API](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search/#api-rest-api-3-search-jql-post).

`view.getContext().siteUrl` scopes **UI presentation/navigation only**, never backend authorization. Failure disables candidate selection/navigation rather than guessing. A user-initiated browser navigation uses normal page access; the app does not prefetch the page. [Forge context and security caveat](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/view/#getcontext).

Format references: [Jira v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/), [link mark](https://developer.atlassian.com/cloud/jira/platform/apis/document/marks/link/), [inlineCard](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/inlineCard/).

**Deferred:** Actual Confluence page reads need a separate design/approval, applicable page/space access, and the documented `read:page:confluence` scope for `GET /wiki/api/v2/pages/{id}`. Cross-product installation/consent must be checked then. [Confluence page API](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/#api-pages-id-get).

### Acceptance tests

- Preserve selection/table/current fields, invoking-user/project scope, safe errors, PAY-style fix-version retrieval and blocker match/nonmatch/not-evaluated behavior.
- Test supported/unsafe/cross-site URL boundaries, text marks/inline cards, malformed hyperlink structures, null/empty/missing/malformed/partial descriptions and all traversal budgets.
- Test deduplication retaining occurrence hyperlinks/paths/text and distinct issue provenance, non-mutation, and no target classification despite suggestive link text.
- Test source/target/basis/time/disclaimers, evidence states, multiple-reference selection/reset, pagination/refresh replacement and release changes.
- Test finding replacement on unavailable evidence, refresh failure/recovery, overlapping same-release requests, and late initial/pagination responses. Keep longer-cycle and changing-page gaps open.
- Run tests, TypeScript, build, ESLint, Forge lint, formatting and diff checks; actual results belong in implementation status. Fixtures do not establish live results.

## Boundary and next step

The assistant made no dependency, scope, installation, storage, LLM, Confluence/external-fetching, or Jira-write changes. The user's separately approved manual description edit is recorded below. No verdict/score, approval inference or drift claim. Only the separately approved development deployment was performed; no staging/production deployment. The support draft remains unsubmitted.

The user's **2026-11-05** report verifies the no-reference app baseline: PAY-1/PAY-2 each show **0 supported references** and **No supported Confluence references in this collected description**, description collection time **05/11/2026, 10:07:03**. Refresh returns 2 visible issues on 1 page, no more visible results, and no errors; first/latest page times match. Blocker check shows **2 evaluated, 0 not evaluated**, one critical PAY-1 finding and PAY-2 evaluated/nonmatching. The user explicitly reports PAY-1's release-blocker label and null resolution. Blocker evidence link rendering is reported, not a 2.3.0 click/navigation. Times are preserved as displayed without index-freshness or timezone inference. Raw transport parity and other local/live gaps remain open.

After confirming PAY-1's Description was initially empty, the user reports manually saving one paragraph, **[Context reference](https://contextguard-dev.atlassian.net/wiki/spaces/SD/pages/229702/Template+-+Decision+documentation)**, with those words hyperlinked to the supplied existing same-site page URL. This latest content supersedes the earlier paragraph proposal containing the page title. **PAY-2 was not edited**, on the user's report. No save time, independent raw ADF read-back, or post-edit unchanged-field/history verification was supplied. Preserve all other PAY-1 fields and leave PAY-2 untouched; no repeat edit is proposed.

**Subsequent actual screenshots supersede the placeholder-only report.** Files **Screenshot 2026-11-05 at 10.29.56.png** and **Screenshot 2026-11-05 at 10.30.10.png** show first/latest page, issue/description/finding collection time **05/11/2026, 10:29:07**, 2 visible issues on 1 page with no more visible results. PAY-1 shows **1 supported reference**, source PAY-1, target page **229702** at **/wiki/pages/viewpage.action?pageId=229702**, **references**, basis **This hyperlink appears in the collected issue description**, and **1 occurrence**. PAY-2 shows **0 supported references** and the known no-supported-reference result. Both show limits and **Target content was not collected; target classification is unverified. Page access is not verified**. Freshness/search-lag disclosure is visible. The blocker check shows 2 evaluated, 0 not evaluated, one critical PAY-1 finding with explanation/action/evidence/time, and PAY-2 as nonmatch. No error banner is visible in the supplied views; no general console/network/error-free claim is made.

The user separately reports direct Jira confirmation of PAY-1's saved hyperlink and page ID, retained **release-blocker** and **Atlas Payments v4.2**, and PAY-2 not edited. Do not infer preservation of every other field or a checked history entry. The screenshots verify single-reference extraction/rendering after the reported refresh, not navigation, multiple-reference selection, deduplication, raw ADF parity, target access/content/classification, partial/missing/unsafe evidence, pagination, or failure/race behavior. The pre-edit **10:07:03** baseline remains separate. Existing local/live gaps remain open except this narrow positive rendering case and displayed disclosures. Documentation only; no assistant Jira write, deployment, scope/installation change, Confluence fetch/creation, or cleanup.
