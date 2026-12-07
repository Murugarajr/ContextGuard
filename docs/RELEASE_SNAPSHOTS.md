# Release snapshots (Phase 2, first slice)

**Status 2026-11-12: deployed to development as 4.0.0, and the Jira installation is upgraded to major 4. The three basic live checks (save, view, delete) passed on 2026-11-12** (see [Live checks](#live-checks--2026-11-12)). Development is the only environment. Everything listed under [Unverified](#unverified-until-a-live-separately-approved-test) remains unverified. **Phase 2 remains incomplete.**

## What it does

On an explicit **Save snapshot** click, the backend collects the selected release's Jira issue list as the invoking user and stores a copy in Forge Key-Value Storage (`@forge/kvs`). A separate **Saved snapshots** panel lists, shows and deletes snapshots. Nothing is loaded until the user clicks **Show saved snapshots**, and snapshots are never mixed into the live issue list or the live blocker check.

Decisions: snapshots expire after **90 days**, at most **10 per release** (approximate), at most **100 issues** each, **Jira data only**.

## What a snapshot stores

Per issue: ID, key, summary, status, status category, type, labels, resolution, the relative `/browse/KEY` link and its collection time. Per snapshot: schema version, snapshot ID, project ID, release kind, ID, title, status and due date, save and expiry times, and coverage (pages retrieved, issues saved, whether Jira reported more issues).

**Never stored:** assignees or any other person (no display names, account IDs or email addresses), descriptions, comments, description references or links, Confluence data, tokens, headers, raw API responses, the saver's identity, cloud ID or site URL. The snapshot is built on the server from a fresh collection; no browser-supplied data is stored. Blocker findings are not stored: the view recomputes them, with the existing rule, from the saved issues the viewer can still see, so a hidden issue never contributes a finding.

## Limitations (also shown in the panel)

- **Edited summaries are not re-checked.** Saved summaries and fields are shown as saved; edits made in Jira afterwards are not reflected.
- **Any user with project access can delete any snapshot.** There is no ownership check.
- **No saver identity is recorded.**
- **Retention after uninstall is unverified.** Forge's storage overview says hosted storage keeps data for 28 days after uninstall, with a recovery request needed within 21 days; the separate data-lifecycle page refers the soft-delete period to Atlassian's SOC 2 report. The app cannot run cleanup code on uninstall.

## Access and requests

Every operation first runs the existing checks as the invoking user: Browse Projects permission, the project read, and the release-scope check (the version or epic must belong to the project). The project always comes from Forge's backend context, never from the payload. A view then runs one ID-only JQL search (`project = P AND id in (…)`, `maxResults: 100`, `fields: ['id']`) and returns only the saved issues Jira confirms are visible now; the rest are counted without content. If Jira does not confirm a complete result (`isLast` not true), the view fails closed with no content.

| Operation | Jira requests (exact)                                             | Storage operations       |
| --------- | ----------------------------------------------------------------- | ------------------------ |
| Save      | 4 (one search page) or 5 (two pages); 3 when refused at the limit | 1 listing, then 1 create |
| List      | 3                                                                 | 1 listing                |
| View      | 4 (3 when the snapshot holds no issues)                           | 1 read                   |
| Delete    | 3                                                                 | 1 delete                 |

These counts are pinned by tests.

## Storage design

- **Key:** `snap:v1:p:{projectId}:r:{version|epic}:{releaseId}:{15-digit save time}-{32 hex random}`. Every key is tested against the documented Forge key pattern and the 500-character limit. The trailing colon after the release ID keeps release 42 apart from release 420.
- **Isolation:** Forge scopes storage per installation; the project and release are in the key and checked again in the stored value.
- **Writes:** `ttl: { value: 90, unit: 'DAYS' }` with `keyPolicy: 'FAIL_IF_EXISTS'`, so a snapshot is never overwritten.
- **Size:** values over **200 KiB** are refused before writing (Forge allows 240 KiB per value).
- **Rate:** Forge KVS allows **4,000 read units and 4,000 write units per minute per installation; one unit is 10 KB, and each request is rounded up to the next 10 KB.** A maximum-size snapshot write uses up to 21 write units.
- **Expiry:** KVS deletes expired keys lazily (up to 48 hours), so every read also checks the stored expiry time and the storage expiry metadata.

## Failure states

| Situation                                                           | Shown as                                                                                                                               |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Storage cannot be read or written                                   | "Snapshots are unavailable: storage could not be read." / "Snapshot not saved: storage could not be written." — never as an empty list |
| Storage rate limit (HTTP 429)                                       | "…the storage rate limit was reached. Try again later."                                                                                |
| 10 snapshots already saved                                          | "Snapshot not saved: this release already has 10 saved snapshots. Delete an older snapshot first." Nothing is deleted automatically    |
| Over 200 KiB                                                        | "Snapshot not saved: this release is too large to store."                                                                              |
| Damaged value, unknown schema, or a project, release or ID mismatch | "This snapshot can't be displayed (unsupported or damaged format)." with a delete option                                               |
| Expired                                                             | Treated as gone; the list counts expired snapshots                                                                                     |
| Two saves at once                                                   | Distinct random keys; both may succeed, so the limit of 10 is approximate                                                              |
| Jira access fails                                                   | The existing request-level denial; no saved content is returned                                                                        |

Logs carry closed codes only: `snapshot_storage_failed` with the operation and reason, and `snapshot_unreadable` with the reason. They never contain keys, IDs, issue content or storage error detail.

## Differences from the proposal

- **No retry on a key conflict.** The installed `@forge/kvs` 2.1.2 does not document the error code for a `FAIL_IF_EXISTS` conflict, so a conflict cannot be recognised reliably. The 128-bit random key suffix makes a collision negligible, and any write failure is reported explicitly without overwriting.
- **Findings are recomputed, not stored**, so hidden issues cannot contribute findings.
- **`@forge/api` moved from 8.4.0 to 8.5.0**, because `@forge/kvs` 2.1.2 requires `^8.5.0`. `package.json` now declares `^8.5.0` so the declared range matches what is installed and tested. The lockfile also gained `@forge/util` 4.0.0, a nested `@forge/manifest` 13.9.0 for `@forge/api`, and the development-only `@colors/colors` 1.5.0.

## `@forge/api` 8.5.0 and Confluence

The `@forge/api` 8.5.0 changelog says it exposes `remoteInstallationRegion` in `getAppContext()` and "align[s] the runtime metadata contract". The Confluence connection check reads `getAppContext().installation.contexts`. The 8.5.0 type definitions still declare that field, but **the effect of the runtime contract change is unverified locally**. Unrecognised or missing metadata is still reported as `unknown`, never as connected. **After any deploy, Confluence target classification should be observed once** before relying on the Confluence path.

## Unverified until a live, separately approved test

- Real KVS limits and latency beyond the single 2-issue save, view and delete below.
- Whether a 429 is what KVS actually returns for its rate limit; no rate-limit or storage error has been observed.
- Lazy TTL deletion timing, and actual removal after 90 days. Whether storage reports the requested expiry is checked by the storage-expiry flag (see [Storage expiry check](#storage-expiry-check-pass-1)), which is not yet deployed.
- How quickly a new snapshot appears in a fresh listing (the check below showed it in the already-loaded list only).
- The installation consent flow. `forge install list` shows major 4, Up-to-date, but it has no scope column, so the `storage:app` grant is implied by the successful saves rather than shown. How the upgrade prompt was answered was not recorded, and bulk-upgrade behaviour is untested.
- Visibility filtering against a genuinely restricted or deleted issue.
- Retention after uninstall. **Decision 2026-11-12: not tested.** It would need the development app uninstalled and reinstalled (scope consent again, Confluence reconnected), so it stays documented as unverified. The app cannot run cleanup code on uninstall.
- The `@forge/api` 8.5.0 `getAppContext()` runtime contract and its effect on **Confluence target classification**, which has not been observed since the deploy.
- All existing **Phase 1 gaps** recorded in `IMPLEMENTATION_STATUS.md` remain open.

## Live checks — 2026-11-12

Development only, Jira project PAY, release **Atlas Payments v4.2** (the only release; 2 issues, PAY-1 and PAY-2). Source at `2460c89`. Each step was approved separately and run once through the UI.

| Check  | Observed                                                                                                                                                                                                                                                                                                                                                     | App calls seen |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| List   | "No saved snapshots for this release." The list had already been loaded before the check began (the panel only loads on a click), so its request was not captured.                                                                                                                                                                                           | not captured   |
| Save   | "Snapshot saved. The saved list can take a moment to update." Entry: 2 issues, expiry 90 days after the save time.                                                                                                                                                                                                                                           | 1              |
| View   | Banner "Saved snapshot — <save time> (9 minutes ago). This is not current Jira data."; "2 saved issues shown"; "Blocker check as of this snapshot" with "2 evaluated · 0 not evaluated" and "Unresolved release blocker: PAY-1 (as of the snapshot)". Shown inside the Saved snapshots panel, separate from the live list, with no owner or assignee column. | 1              |
| Delete | In-page prompt "Delete this snapshot for everyone?" with Confirm delete and Cancel (no backend call to show it); after confirming, "Snapshot deleted." and "No saved snapshots for this release."                                                                                                                                                            | 1              |

The browser network log showed no other app calls; request and response bodies, tokens and headers were not captured. After each of save, view and delete, `forge logs --environment development --since 15m` returned no log lines at all, so neither `snapshot_storage_failed` nor `snapshot_unreadable` appeared. Logs can arrive late, so this covers only failures logged by each run. Storage holds no snapshot for this release after the checks.

## Comparison with current Jira data

**Status 2026-11-12: deployed to development as 4.1.0 (minor; no installation upgrade needed), and the basic live checks passed on 2026-11-12** (see [Comparison live checks](#comparison-live-checks--2026-11-12)). The partial and hidden paths remain unverified live. **Phase 2 remains incomplete.**

An open snapshot has a **Compare with current** button. The backend re-checks access, reads the snapshot (1 storage read), collects the release again as the invoking user (1 or 2 search pages), and only when saved issues are missing from those pages runs one ID-only visibility search. That is **4 to 6 Jira requests**, pinned by tests. The current issues pass through the same allowed-field copy as a save, so no person, description or comment data is returned. Nothing is written to storage.

Issues are matched by ID. The result shows:

- **Added since the snapshot**, **No longer in this release** (saved issues you can still see that have left the release), and **Changed**, with before and after text for key, summary, status, status category, resolution and labels. Label order is ignored; resolutions are compared by ID.
- **Blocker check change**, using the existing label/resolution rule on both sides: new, no longer blockers, left the release, still blockers.
- **Linked blocker check change** (added locally after 4.8.0, undeployed): evaluates compact, visibility-filtered `linkedBlockers` metadata captured alongside new v1 snapshots (`added`, `cleared`, `leftRelease`, `unchanged`, `notEvaluated`, and `unavailableEvidence`). Legacy v1 snapshots without `linkedBlockers` parse cleanly and report unavailable linked-blocker evidence instead of inferring changes.
- Counts of unchanged and hidden issues.

| Situation                                                    | Shown as                                                                                                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Both sides complete, nothing differs, nothing hidden         | "No differences between the snapshot and the issues collected now." (never shown otherwise)                                                      |
| Current release has more than 2 pages                        | "Partial: …" with the pages loaded; "No longer in this release" is not reported, and saved issues missing from the loaded pages are only counted |
| Saved issues the viewer can no longer see                    | Counted only; their content never appears, and they never contribute to the blocker change                                                       |
| Visibility search not confirmed complete (`isLast` not true) | Request-level error; no comparison                                                                                                               |
| Current collection fails                                     | "Comparison unavailable: current Jira data could not be loaded." No partial comparison                                                           |
| Storage read fails, rate limit, damaged or missing snapshot  | "Comparison unavailable: …" with the reason                                                                                                      |
| The snapshot itself was partial                              | Note that issues shown as added may already have been in the release                                                                             |

The header always shows both timestamps: "Snapshot saved <time> (<age>) compared with Jira collected <time>", with a note that Jira search may lag recent edits. A comparison that finishes after another snapshot was opened, or after the release changed, is dropped.

### Comparison live checks — 2026-11-12

Development 4.1.0, Jira project PAY, release **Atlas Payments v4.2** (2 issues, PAY-1 and PAY-2). Source at `c31cc75`. `forge deploy` ran its own lint with "No issues found", so there was no MAJOR_VERSION_RULE; `forge install list` showed major 4, Up-to-date, and the **Compare with current** button confirmed 4.1.0 was in use. Each step was approved separately and run once through the UI.

| Step                      | Observed                                                                                                                                                                         | App calls | Closed-code events |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------ |
| List                      | "No saved snapshots for this release."                                                                                                                                           | 1         | not checked        |
| Save                      | Saved 18:25:09, 2 issues, 90-day expiry                                                                                                                                          | 1         | not checked        |
| View                      | Banner with age, "2 saved issues shown", "Unresolved release blocker: PAY-1 (as of the snapshot)", **Compare with current** button present                                       | 1         | not checked        |
| Compare, no edit          | Both timestamps; "0 added · 0 no longer in this release · 0 changed · 2 unchanged"; "No differences between the snapshot and the issues collected now."; "Still blockers: PAY-1" | 1         | none               |
| Compare after a Jira edit | A test label `snapshot-compare-test` was added to PAY-2. Both timestamps; "1 changed · 1 unchanged"; Changed: PAY-2, Labels, "No labels" → "snapshot-compare-test"               | 1         | none (2 checks)    |
| Delete                    | In-page "Delete this snapshot for everyone?" prompt; then "Snapshot deleted." and "No saved snapshots for this release."                                                         | 1         | none               |

Notes:

- The test label was removed again after the comparison. PAY-2 has no labels, as before. The add and the remove were both made, but the matching History entries were not directly checked: PAY-2's History panel was already open and was not refreshed afterwards.
- Jira search reflected the label edit within about a minute.
- Each log check was `forge logs --environment development --since 15m`; every run returned no log lines at all. Logs can arrive late, so each check covers only failures logged by its run.
- The browser network log showed one app call per action. It also showed Forge context-token refreshes, Jira's own telemetry (`xp.atlassian.com`), and after the delete one Jira gateway GET to a different persisted query, accepted as Jira page background traffic. Request and response bodies, tokens and headers were not captured.
- Storage holds no snapshot for this release after the checks.

**Still unverified live:** comparison with more than 2 pages of current issues (the partial path), a genuinely restricted issue (the hidden path), latency at scale, and Jira index lag under load.

## Comparison between two snapshots

**Status 2026-11-12: deployed to development as 4.2.0 (minor; no installation upgrade needed), and the basic live checks passed on 2026-11-12** (see [Snapshot-to-snapshot live checks](#snapshot-to-snapshot-live-checks--2026-11-12)). A restricted issue, more than 100 combined issue IDs and partial snapshots remain unverified live. **Phase 2 remains incomplete.**

When a snapshot is open and the release has at least one other loaded snapshot, a **Compare with another snapshot** dropdown lists the other snapshots by save time (the open one is never offered). Whatever the order of choice, the earlier save is "before" and the later save is "after". With only one snapshot the panel says "Save another snapshot to compare."

Both sides come from storage: **2 storage reads** and **no Jira issue collection**. Jira is only asked which saved issues the viewer can still see, with ID-only searches of at most 100 IDs each over both snapshots' issues, so **3 to 5 Jira requests** in total (3 access and scope checks, then 0, 1 or 2 visibility searches). These counts are pinned by tests. Nothing is written.

The result uses the same layout as the comparison with current Jira data: added, no longer in this release, changed (before and after text for key, summary, status, status category, resolution and labels), blocker change, and unchanged and hidden counts. The header reads "Snapshot saved <A> (<age>) compared with snapshot saved <B> (<age>). Neither is current Jira data."

| Situation                                                 | Shown as                                                                                                                 |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Neither snapshot partial, nothing differs, nothing hidden | "No differences between the two snapshots." (never shown otherwise)                                                      |
| An issue the viewer can't see now, on either side or both | Excluded from both sides and counted once; its content never appears and it never contributes to the blocker change      |
| Later snapshot partial                                    | "Partial: the later snapshot holds only part of the release…"; "No longer in this release" is not reported, only counted |
| Earlier snapshot partial                                  | Note that issues shown as added may already have been in the release                                                     |
| Either visibility search not confirmed complete           | Request-level error; no comparison                                                                                       |
| A snapshot missing, expired or damaged                    | "Comparison unavailable: the earlier/later snapshot …", naming which one                                                 |
| Storage read fails or rate limit                          | "Comparison unavailable: …" with the reason; closed log code `snapshot_storage_failed`, operation `compare-snapshots`    |
| The same snapshot twice                                   | Not offered in the UI; refused by the backend with INVALID_INPUT before any request                                      |

A comparison that finishes after another snapshot was opened, or after the release changed, is dropped.

### Snapshot-to-snapshot live checks — 2026-11-12

Development 4.2.0, Jira project PAY, release **Atlas Payments v4.2** (2 issues, PAY-1 and PAY-2). Source at `913abff`. `forge deploy` ran its own lint with "No issues found", so there was no MAJOR_VERSION_RULE; `forge install list` showed major 4, Up-to-date, and the **Compare with another snapshot** dropdown confirmed 4.2.0 was in use. Each step was approved separately and run once through the UI.

| Step             | Observed                                                                                                                                                                                                                                                                          | App calls    | Closed-code events |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------ |
| List             | "No saved snapshots for this release."                                                                                                                                                                                                                                            | 1            | —                  |
| Save A           | Saved 19:06:12, 2 issues; PAY-2 had no labels                                                                                                                                                                                                                                     | 1            | —                  |
| Jira edit        | Test label `snapshot-pair-test` added to PAY-2                                                                                                                                                                                                                                    | — (Jira)     | —                  |
| Save B           | Saved 19:08:31, 2 issues                                                                                                                                                                                                                                                          | 1            | —                  |
| View A           | Banner with age, 2 saved issues; **Compare with another snapshot** dropdown present                                                                                                                                                                                               | 1            | —                  |
| Compare A with B | "Snapshot saved 19:06:12 (2 minutes ago) compared with snapshot saved 19:08:31 (just now). Neither is current Jira data."; "0 added · 0 no longer in this release · 1 changed · 1 unchanged"; Changed: PAY-2, Labels, "No labels" → "snapshot-pair-test"; "Still blockers: PAY-1" | 1            | none               |
| Cleanup          | Label removed from PAY-2; B and then A deleted after the in-page "Delete this snapshot for everyone?" prompt; "No saved snapshots for this release."                                                                                                                              | 1 per delete | none               |

Notes:

- The comparison was started from the earlier snapshot (A) and still showed A as "before" and B as "after", with both save times and ages.
- Jira is back to its pre-test state: PAY-2 has no labels, and its history records the add and remove. Storage holds no snapshot for this release after the checks.
- Each log check was `forge logs --environment development --since 15m`; every run returned no log lines, so neither `snapshot_storage_failed` nor `snapshot_unreadable` appeared. Logs can arrive late, so each check covers only failures logged by its run.
- The browser network log showed one app call per ContextGuard action. It also showed Jira's own requests while editing PAY-2, Jira telemetry (`xp.atlassian.com`), and after the last delete a cookie-consent read (`/gateway/api/consenthub/…`), accepted as Atlassian page background traffic. Request and response bodies, tokens and headers were not captured.

**Still unverified live:** a genuinely restricted issue (the hidden path), more than 100 combined issue IDs (the split visibility search), and partial snapshots.

## Storage expiry check (Pass 1)

**Status 2026-11-12: implemented and verified locally only. NOT deployed and NOT live-verified.** Development remains 4.2.0.

Every listing already reads the expiry time storage reports for each snapshot. Each listed snapshot now carries a storage-expiry flag comparing that time with the expiry saved in the snapshot:

| Flag        | Meaning                                                      | Shown in the list               |
| ----------- | ------------------------------------------------------------ | ------------------------------- |
| `confirmed` | Storage reports an expiry within one day of the saved expiry | nothing extra                   |
| `missing`   | Storage reports no expiry, or one that cannot be parsed      | "(storage expiry not reported)" |
| `mismatch`  | Storage reports an expiry more than one day away             | "(storage expiry differs)"      |

A just-saved snapshot has no flag, because a save makes no extra storage read to check it; the next listing sets it. Listings keep their request counts (3 Jira requests and 1 storage listing). A snapshot is still hidden as soon as **either** expiry has passed, whatever the flag. There is no shortened expiry for testing.

**Scale and partial snapshots** needed no code change: both paths already existed. New integration tests run them end to end through the resolvers with real-size data: 100 issues with 255-character summaries and ten labels each stay under 200 KiB; a partial snapshot compared with a 3-page current release takes the partial path (2 pages loaded, "no longer in this release" suppressed, 10 missing issues counted); and two 100-issue snapshots combine to 200 IDs in two visibility searches of 100.

**Live checks still to run, each separately approved:** the storage-expiry flag on one saved snapshot; then, with a test release of more than 100 issues imported by the user, a partial save, a comparison with current data, a membership change, and a snapshot-to-snapshot comparison over more than 100 combined IDs.

## Scale live check and visibility-search pagination (Pass 1)

### Live check so far — 2026-11-12 (development 4.3.0, provisional)

Test data: 110 test issues **PAY-3 to PAY-112**, label `cg-scale-test`, imported by the user into PAY and assigned to the unreleased fix version **CG Scale Test**. Read-only checks confirmed a Jira search for `project = PAY AND labels = "cg-scale-test" AND fixVersion = "CG Scale Test"` returned 110 results and PAY-3 shows Fix versions: CG Scale Test. Selecting the release in ContextGuard showed "50 visible issues loaded · 1 page retrieved · … More visible results remain."

Throughout, Jira showed a banner that it was refreshing work items after a migration and that JQL and other searches "might not show every item" for up to 12 hours, so these results are provisional.

| Step            | Observed                                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Save snapshot A | Saved 20:57:23, **100 issues (partial)**, expires in 90 days (1 app call)                                                                                         |
| View snapshot A | **Failed, fail-closed:** "Saved snapshot could not be shown: Jira could not confirm which saved issues you can still see. Try again." No saved content was shown. |

**What the error means.** The message comes only from the visibility check receiving an HTTP 200 answer whose `isLast` was not `true`, or whose `issues` was not an array; request failures show different messages. Before this fix the ID-only search could not request a second page and treated any first page not marked last as incomplete. **Suspected cause (not established):** Jira returned the 100 saved IDs over more than one page. The exact condition was not recorded, because this failure is not logged; the migration re-indexing is an alternative explanation.

At that point the comparison with current data, the log check and the later steps were not run; they followed on 4.4.0 (below).

### Live check on development 4.4.0 — 2026-11-12 (provisional)

The visibility-search pagination fix (`9ba343d`) was deployed to development as **4.4.0**. The Jira migration warning was still showing for every step below, so these results remain provisional. Each step was approved separately and run once; each ContextGuard action made one app call.

| Step                                   | Observed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| View snapshot A (existing, 20:57:23)   | **Opened.** "100 saved issues shown"; no hidden-issue note; partial note "This snapshot holds 100 issues; Jira reported more issues in this release when it was saved."; first saved key PAY-3, last PAY-102; blocker check 100 evaluated, no matches                                                                                                                                                                                                                                                                 |
| Compare A with current data            | 0 added · 0 no longer in this release · 0 changed · **100 unchanged**; "Partial: the current release has more issues than were loaded (2 pages). Issues no longer in this release are not reported."; removals explicitly not reported; no hidden-issue note; no blockers on either side                                                                                                                                                                                                                              |
| Log check (`forge logs … --since 15m`) | No `snapshot_storage_failed` or `snapshot_unreadable` lines (no log lines at all). The visibility error is not logged under these names, so this does not show that no visibility check failed.                                                                                                                                                                                                                                                                                                                       |
| User bulk edit                         | CG Scale Test removed from PAY-3 to PAY-12 (not deleted). Read-only Jira searches then showed those 10 still labelled with no version, and exactly 100 labelled issues, PAY-13 to PAY-112, in CG Scale Test.                                                                                                                                                                                                                                                                                                          |
| Save snapshot B                        | Saved 21:33:41, **100 issues (partial)**                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Compare A with B                       | Header: "Snapshot saved 12/11/2026, 20:57:23 (42 minutes ago) compared with snapshot saved 12/11/2026, 21:33:41 (6 minutes ago). **Neither is current Jira data.**" Both partial notes shown. **10 added (PAY-103 to PAY-112) · 0 changed · 90 unchanged**; "No longer in this release: not reported, because the later snapshot holds only part of the release."; a separate count "10 issues from the earlier snapshot are not in the later one" (no keys listed); no hidden-issue note; no blockers on either side |

**Observed versus inferred.** The table records what the page showed. Which Jira requests the server made (for example whether the visibility search paged, or how the 110 combined IDs were batched) cannot be seen from the browser and is not established by these checks. The 10 added keys and 90 unchanged are consistent with B holding PAY-13 to PAY-112, but B's exact membership is not proven by its saved count. The cause of the original failed view on 4.3.0 remains unconfirmed.

**What "partial" means.** A snapshot, or the current side of a comparison, is partial when completeness was not established within the two-page budget: after two pages of 50 Jira still offered a continuation (a page not marked last, with a token). Reaching 100 issues alone does not make a snapshot partial; 100 issues whose second page is marked last are complete, which local tests pin. A release with exactly 100 issues **may** therefore be partial if Jira offers a continuation after the second page, as snapshot B was. A continuation token does not by itself prove that another matching issue exists; the app does not look further.

**Not verified live in this exercise:** a removal listed (rather than suppressed) because the later snapshot or current result was complete; a genuinely restricted issue; and Jira's actual page sizes for ID-only searches.

At the time of these checks, cleanup was pending: snapshots A (20:57:23) and B (21:33:41), the 110 test issues (PAY-3 to PAY-112) and the CG Scale Test version were left in place. Cleanup was then completed the same day (below).

### Scale-test cleanup — 2026-11-12 (completed)

Each step was approved separately and run once.

| Step                       | Observed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delete snapshots           | B (21:33:41) and then A (20:57:23) deleted through each row's in-page "Delete this snapshot for everyone?" prompt; each showed "Snapshot deleted."; the saved-snapshot list then showed "No saved snapshots for this release." for CG Scale Test, before the version was deleted.                                                                                                                                                                                                                                                                             |
| Delete the 110 test issues | The first bulk-delete attempt was **refused** ("We can't delete these work items. You need permission from an admin first."); nothing was deleted. The account's current permissions were then checked (Browse Projects, Delete Issues and the global Make bulk changes all granted), and a fresh attempt on exactly the 110 verified issues PAY-3 to PAY-112 showed Jira's "Delete 110 work items?" confirmation and completed: "Bulk action complete. You've edited 110 work items.", with no failures shown. The original refusal's cause remains unknown. |
| Verify                     | Follow-up searches showed **0** `cg-scale-test` issues and only **PAY-1 and PAY-2** in PAY.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Delete the version         | CG Scale Test was verified empty on its own version page ("No work items have been added yet"; 0 done, in progress and to do), then deleted after Jira's "Delete CG Scale Test?" confirmation. Jira confirmed "CG Scale Test deleted".                                                                                                                                                                                                                                                                                                                        |
| Final state                | Releases lists only Atlas Payments v4.2, still Unreleased; PAY-1 and PAY-2 still exist.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

Jira's migration warning was still active throughout, so the search-based verification keeps that caveat; the deletions themselves are recorded from Jira's own completion messages. The test data is removed, but cleanup does not restore Jira's historical state. PAY-2's labels were edited in the earlier comparison tests: its history records the `snapshot-pair-test` add and remove; the `snapshot-compare-test` add and remove were made, but their History entries were not directly checked.

### Visibility-search pagination fix

**Status 2026-11-12: deployed to development as 4.4.0** (`9ba343d`). Live, the view of the existing 100-issue snapshot A now opens, and both comparison paths completed (see the 4.4.0 live check above). Whether pagination was the cause of the original failure remains unconfirmed.

`visibleIssueIds` now follows Jira's continuation tokens within each batch of at most 100 saved IDs, using the same JQL, `maxResults: 100`, `fields: ['id']` and the invoking user on every page. A token is sent back exactly as received. Returned IDs are de-duplicated; requested IDs that never come back are treated as not visible (restricted or deleted) once Jira confirms the result is complete. Results are returned only after the whole batch, and in snapshot-to-snapshot comparison every batch, has been checked. `snapshotService` batching and the permission checks are unchanged.

The check **fails closed**, returning no saved content, on: a page that is not an object or has no `issues` array; an item without a valid issue ID; an ID outside the requested batch; `isLast` that is not a boolean; a final page (`isLast: true`) that still carries a token (including `null`); a continuing page (`isLast: false`) whose token is absent, `null`, empty, whitespace-only or not a string; any token seen before in the same batch, including longer cycles such as A → B → A; and the request budget being exhausted. Request failures keep their own error. The completeness rule is unchanged: only `isLast: true` with no token counts as complete.

**Safety budget:** at most **10 requests per batch**. If page 10 still asks for more, the check fails without an eleventh request. This bounds work and runaway pagination; it is not a guarantee that every valid Jira pagination sequence fits within 10 pages.

| Operation            | Jira requests before | Jira requests now                                                   |
| -------------------- | -------------------- | ------------------------------------------------------------------- |
| View                 | 4 (3 when empty)     | 3 + visibility pages: 4 to 13 (3 when empty)                        |
| Compare with current | 4 to 6               | 3 + 1 or 2 issue pages + 0 to 10 visibility pages: at most 15       |
| Snapshot to snapshot | 3 to 5               | 3 + up to 10 visibility pages per batch, 0 to 2 batches: at most 23 |

When Jira answers in one page the counts are as before.

**Still unverified live:** whether pagination was the cause of the failed view, and whether any live visibility search actually paged; and Jira's real page sizes for ID-only searches. The migration warning applies to the live checks above.

## Forge lint result — 2026-11-12

A local `forge lint` run (CLI 15.0.0, no flags, no login, no deploy, no acknowledgement) exited with code 1. It reported one **approval-level `MAJOR_VERSION_RULE`** finding in `manifest.yml`:

> This deployment triggers a major version upgrade in the default environment because: Change due to scope modification

The finding is relative to the currently deployed default (development) environment. The run most likely used the existing stored Forge session to read that state. The CLI also printed an update notice (15.0.0 to 15.1.0), which was not acted on.

**Confirmed:** the `storage:app` scope change makes the next deployment a major version. At the time of the lint run, development was still 3.1.0 and nothing was deployed; the later 4.0.0 deploy and live checks are recorded above. **Phase 2 remains incomplete**.
