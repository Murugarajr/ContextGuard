# Release snapshots (Phase 2, first slice)

**Status 2026-11-12: implemented and verified locally only. NOT deployed.** Development remains 3.1.0, so snapshots are not available on any site. Adding the `storage:app` scope makes the next deployment a major version, as confirmed by `forge lint` on 2026-11-12 (see below). That needs a separately approved deploy and Jira installation upgrade. **Phase 2 remains incomplete.**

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

- Real KVS behaviour, limits and latency.
- Whether a 429 is what KVS actually returns for its rate limit.
- Lazy TTL deletion timing.
- How quickly a new snapshot appears in listings.
- The installation upgrade and consent flow, and how `storage:app` is handled on upgrade (including bulk-upgrade behaviour).
- Visibility filtering against a genuinely restricted or deleted issue.
- Retention after uninstall.
- The `@forge/api` 8.5.0 `getAppContext()` runtime contract and its effect on Confluence classification.

## Forge lint result — 2026-11-12

A local `forge lint` run (CLI 15.0.0, no flags, no login, no deploy, no acknowledgement) exited with code 1. It reported one **approval-level `MAJOR_VERSION_RULE`** finding in `manifest.yml`:

> This deployment triggers a major version upgrade in the default environment because: Change due to scope modification

The finding is relative to the currently deployed default (development) environment. The run most likely used the existing stored Forge session to read that state. The CLI also printed an update notice (15.0.0 to 15.1.0), which was not acted on.

**Confirmed:** the `storage:app` scope change makes the next deployment a major version. **Still unverified:** the installation upgrade and consent flow, and how `storage:app` is handled on upgrade. Development remains 3.1.0, nothing is deployed, and **Phase 2 remains incomplete**.
