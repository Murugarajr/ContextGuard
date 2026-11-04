# Phase 1 manual Jira test data

Site: **contextguard-dev.atlassian.net**. Project: **Atlas Payments (PAY)**.

The user has manually verified ContextGuard navigation, page rendering with the Dev badge, and the "No releases found" empty state. Release selection, live issue retrieval, and independent backend request success remain pending. The assistant must not create Jira data automatically. ContextGuard remains read-only with only `read:jira-work`.

## 1. Verified PAY create metadata

Evidence source: the user returned complete browser metadata on 2026-11-04. All 16 Task fields were returned (`startAt: 0`, `maxResults: 100`, `total: 16`). The assistant did not independently authenticate to Jira or reuse the rejected saved API token.

| Field/configuration    | Verified value                                                                         |
| ---------------------- | -------------------------------------------------------------------------------------- |
| Project                | PAY, ID `10000`                                                                        |
| Issue type             | Task, ID `10001`                                                                       |
| Required create fields | `project`, `issuetype`, `summary`                                                      |
| Required custom fields | None                                                                                   |
| `fixVersions`          | Available, optional, supports set/add/remove; allowed values were empty before Stage 1 |
| Priority               | Defaults to Medium, ID `3`                                                             |
| Assignee               | Has a default; value was not returned and must not be guessed                          |
| Description and labels | Available, optional                                                                    |

The exact read-only metadata endpoint for this type is:

```text
https://contextguard-dev.atlassian.net/rest/api/3/issue/createmeta/PAY/issuetypes/10001?startAt=0&maxResults=100
```

Recheck this after version creation to confirm that its real ID is an allowed `fixVersions` value. Leave optional priority and assignee fields out of the minimal issue requests so their existing defaults apply; do not infer the assignee's identity. Required-field metadata is a preflight; Jira's live workflow validators remain authoritative. Do not change screens, schemes, permissions, or subscriptions. Official reference: [create issue metadata](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/#api-rest-api-3-issue-createmeta-projectidorkey-issuetypes-get).

## 2. Minimal data required by the implemented collector

| Object             | Minimum for this test                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Version            | Belongs to PAY; name `Atlas Payments v4.2`; `released: false`; `archived: false`; Jira supplies its numeric ID/project ID                                                 |
| Each of two issues | Belongs to PAY; an actual available standard issue type; a distinct summary; `fixVersions` contains this exact version; every additional field PAY requires for that type |
| Access             | The invoking user can browse PAY and both issues; issue-security and app-access restrictions must permit the reads                                                        |

Jira supplies each issue's ID, key, workflow status, and update time. The current table reads summary, status, type, assignee, and update time. An unassigned issue is supported; an owner is not required by ContextGuard. No epic, sprint, description, acceptance criteria, labels, release date, due date, story points, PR, or Confluence page is required by this fix-version path. PAY may independently require some of those fields for creation; complete its actual required fields rather than changing configuration.

## 3. Stage 1: version created and verified — do not repeat

The user explicitly approved this request and executed it manually in the existing signed-in, same-origin Jira browser session. Creation returned HTTP **201** and version ID **`10000`**, name **Atlas Payments v4.2**. Separate read-back returned HTTP **200** and `Matches all approved version properties: true`, confirming the name, project ID `10000`, `released: false`, and `archived: false`. These results were supplied by the user on 2026-11-04. The assistant did not execute the request or use terminal credentials. **Do not recreate the version.** The following is the historical approved request:

```http
POST https://contextguard-dev.atlassian.net/rest/api/3/version
Accept: application/json
Content-Type: application/json

{
  "name": "Atlas Payments v4.2",
  "projectId": 10000,
  "released": false,
  "archived": false
}
```

The version belongs to PAY, is unreleased and not archived, and was created without explicit dates, description, driver, or other optional configuration. The API requires Administer Jira or Administer Projects; the user previously verified Administer Jira. See [Create version](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-project-versions/#api-rest-api-3-version-post).

The verified read-only endpoint is `GET /rest/api/3/version/10000`. The project version list is available for further read-only checks:

```text
https://contextguard-dev.atlassian.net/rest/api/3/project/PAY/version?startAt=0&maxResults=100
```

Inspect further pages if needed. If a matching version already exists, verify its ID and project rather than creating a duplicate. Report access or onboarding blockers; do not change Jira configuration as a workaround.

## 4. Stage 2: complete Task requests awaiting approval

No issue creation is approved yet. The real version ID is verified as `10000`. The user requested these two complete payloads, each sent separately to `POST https://contextguard-dev.atlassian.net/rest/api/3/issue` with `Accept: application/json` and `Content-Type: application/json`:

```json
{
  "fields": {
    "project": { "id": "10000" },
    "issuetype": { "id": "10001" },
    "summary": "Implement instant refund validation",
    "fixVersions": [{ "id": "10000" }]
  }
}
```

```json
{
  "fields": {
    "project": { "id": "10000" },
    "issuetype": { "id": "10001" },
    "summary": "Review refund processing requirements",
    "fixVersions": [{ "id": "10000" }]
  }
}
```

| Payload field         | First Task                            | Second Task                             |
| --------------------- | ------------------------------------- | --------------------------------------- |
| `fields.project.id`   | `"10000"`                             | `"10000"`                               |
| `fields.issuetype.id` | `"10001"`                             | `"10001"`                               |
| `fields.summary`      | `Implement instant refund validation` | `Review refund processing requirements` |
| `fields.fixVersions`  | `[{ "id": "10000" }]`                 | `[{ "id": "10000" }]`                   |

Only the four metadata-confirmed fields are included. Optional description, labels, priority, and assignee are omitted; Jira supplies its existing defaults, workflow status, and actual issue IDs/keys. No resulting keys are assumed. Leave both Tasks at their initial status, without a sprint or epic. A post-creation metadata refresh has not been supplied; the version's ID and project membership have been read back successfully.

After explicit approval for both requests, provide a user-run script that verifies the exact origin, uses the existing same-origin browser session, makes at most one POST attempt for each issue, and displays distinct status/response results for both. Do not print credentials, retry automatically, or recreate the version. If a result fails or is uncertain, verify existing issues using any returned issue ID/key, or search PAY and version `10000` for the exact summary before proposing another attempt. Do not rerun a batch containing an already-created Task.

## 5. Verify without creating additional content

1. Open ContextGuard in PAY and select **Refresh release list**. Expect **Atlas Payments v4.2 · Unreleased** under Fix versions. A version can be discovered even before it has issues.
2. Select that release. Compare the two actual issue keys, summaries, statuses, and owners against Jira. An unassigned owner should display **Unassigned**.
3. Select **Refresh issues** and verify the same data is retrieved. Keep pending checks unverified if the result is an error or empty list instead.
4. To check membership separately, open each actual issue with a read-only request:

```text
https://contextguard-dev.atlassian.net/rest/api/3/issue/ACTUAL_ISSUE_KEY?fields=project,issuetype,summary,fixVersions,status,assignee,updated
```

5. In the browser's Network tools, capture the relevant Forge invocation result/status where available. A successful independent REST GET does not prove the Forge resolver succeeded. Record successful resolver/retrieval evidence separately from screenshots of page or empty-state rendering. Do not copy authorization headers, cookies, or tokens.

The implemented JQL for this dataset is `project = 10000 AND fixVersion = 10000 ORDER BY key ASC`. Project and version happen to have the same numeric ID in their separate Jira namespaces; both values are based on the user's verified results. Search requests use Jira's enhanced search endpoint and pagination, under the invoking user's access.

## 6. Error-versus-empty verification

Code review and local regression tests establish that non-2xx transport results become typed errors, resolver errors return `ok: false`, the frontend bridge rejects them, and the UI renders an alert instead of "No releases found." Local coverage includes permission, missing-resource, rate-limit, generic upstream, bridge, version discovery, issue-type discovery, epic search, selected-version lookup, and issue search failures. A successful empty list is handled separately.

This is not a claim that live backend requests succeeded, or that a deployed failure was independently observed. No live permission changes, deliberately broken Jira data, new scopes, app deployment, or reinstall are required for this review. Phase 1 remains incomplete until actual release selection and live issue retrieval are verified.
