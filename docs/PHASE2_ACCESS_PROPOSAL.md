# Phase 2: access proposal for the next source

Updated 2026-11-07. **The exact local manifest declarations below and a subsequent bounded local selected-page implementation were approved and applied. No cloud action is authorized.** The [selected-page slice](CONFLUENCE_SELECTED_PAGE.md) adds explicit on-demand collection through mocked/testable transport, preserving Jira evidence, shared contracts and the grouped Jira view. Installed development **2.3.0** still has only **read:jira-work**. See [current verification results](../IMPLEMENTATION_STATUS.md); local tests do not establish live Confluence access. Forge's scope-driven **MAJOR_VERSION_RULE remains unapproved**.

**Historical investigation:** the earlier separately approved reliability investigation was accepted as concluded for now: repeated checks passed with 242 tests, but the original failure remained unexplained. Its [evidence report](TEST_RELIABILITY_INVESTIGATION.md) is preserved. The subsequent Confluence approval authorized local implementation only; any new validation failures are recorded separately, not presented as an explanation/fix of that original incident.

## Next item: Confluence collection

The Jira description reference proves only that a hyperlink appears in a collected description. Reading the target's content/version needs app access to Confluence. The local collector uses backend `api.asUser().requestConfluence`, preserving the invoking user's page/space access and app access rules. No saved API token, browser-session credentials or elevated `asApp()` reads are used.

The [Confluence v2 page endpoint](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/#api-pages-id-get), [page versions](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-version/#api-pages-id-versions-get) and [page-label endpoint](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-label/#api-pages-id-labels-get) use **read:page:confluence**. The first collector will retrieve only explicit same-site page IDs obtained from collected description references, after backend release/user/project validation and trusted site-origin validation. No site-wide page search is proposed.

Implemented local reads (transport mocked in tests; no live calls; IDs and cursors validated; fixed routes, never arbitrary target URLs):

- `GET /wiki/api/v2/pages/{pageId}?body-format=atlas_doc_format&include-labels=true&include-version=true`
- `GET /wiki/api/v2/pages/{pageId}/versions?limit=20`
- `GET /wiki/api/v2/pages/{pageId}/labels?limit=50`, with bounded cursor continuation.

All are read-only. The model retains returned page title, version, bounded plain text, labels, owner ID, evidence and collection time with explicit field availability. It retains partial/unavailable/denied/failed distinctions and pagination limits. A title, template, author, owner or link does not establish decision/requirement classification, approval or acceptance. Classification always stays unverified in this slice; approvers are not fetched. No Phase 4 claims/drift or Phase 3 score is implemented.

## Exact approved local manifest change — applied, not deployed

Add **one** read scope to the existing list, preserving `read:jira-work`:

```yaml
permissions:
  scopes:
    - read:jira-work
    - read:page:confluence
```

Add Jira-required / Confluence-optional compatibility under the existing `app` object; preserve its ID/runtime:

```yaml
app:
  compatibility:
    jira:
      required: true
    confluence:
      required: false
```

[Forge's app-compatibility documentation](https://developer.atlassian.com/platform/forge/app-compatibility/) describes required/optional Jira–Confluence compatibility. Adding the local declaration is not proof that the existing installation is connected to Confluence. This proposal does **not** authorize deployment, installation/upgrade, connecting an app, granting consent, permission changes or data edits. Any such cloud step needs its own explicit approval with the exact target/action after local implementation and checks.

**Scope sufficiency:** the three documented page-specific routes above require **read:page:confluence**, including page versions and page labels. No additional label/history/metadata scope is proposed. The distinct site-wide `GET /wiki/api/v2/labels` endpoint requires `read:label:confluence`; it is excluded. User/space permissions and app access rules still apply. A documented scope is not proof of installed access, actual response fields or complete history/labels. If a field cannot be collected, preserve that limitation explicitly; do not convert it to empty evidence or silently broaden scopes. No user-profile, approval, classification or other metadata endpoint is planned.

**Local implementation complete; cloud proposal unexecuted:** selected-page collection/normalization/resolver/UI and focused mocked tests are implemented. The [slice report](CONFLUENCE_SELECTED_PAGE.md#next-cloud-action-proposal--not-executed-or-authorized) gives the exact conditional development deployment proposal, including the known major-version acknowledgment. Read the latest default-check results before treating the build as deployment-ready. No additional scope, dependency, installation, connection, consent or live read is approved. Broader multi-source orchestration, page aggregation and decision semantics remain pending.

Local collector/normalization/resolver/UI tests mock the Confluence transport. They cannot establish live access. Known missing app connection, ambiguous errors, denied page access and partial history/labels are tested without manufacturing live permission failures or changing page content. Existing page **229702** remains a possible later manual read case, not permission to fetch or edit it now; it was not fetched.

## Later Phase 2 access dependencies — not part of this approval

- **Bitbucket:** no authorized workspace/repository/authentication path is configured. The current [required-app compatibility model](https://developer.atlassian.com/platform/forge/app-compatibility/) supports Jira and Confluence; do not assume `requestBitbucket` works from the existing Jira installation. Select and verify a supported authenticated read transport and source boundaries before implementation. No API token/provider secret or repository is invented, and no Global Apps migration is proposed.
- **Teamwork Graph:** verify SDK support, the specific query/object scopes and tenant availability against the [current tutorial](https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/) and [scope reference](https://developer.atlassian.com/platform/teamwork-graph/scopes/). Docs contain older EAP wording alongside Preview guidance; no live availability or blanket scope approval is inferred. Do not add scopes or query organization-wide data in this step.
- **Forge Storage:** the [current KVS API](https://developer.atlassian.com/platform/forge/storage-reference/kvs/) requires **storage:app** and uses `@forge/kvs`. Neither scope nor package is added. First propose account/project/release partitioning, permission revalidation of every cached object, expiry/invalidation, bounded storage and failure behavior. Cached private content must not be served merely because project access still succeeds.

No Phase 2 source collector or persistence item should be marked complete simply because its typed contract or unavailable-source UI exists. Mark implementation, local fixture verification and deployed/live acceptance separately.
