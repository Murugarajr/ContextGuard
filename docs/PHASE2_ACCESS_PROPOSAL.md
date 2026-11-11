# Phase 2: access proposal for the next source

**Status 2026-11-11:** the serverInfo-based trusted-site identity repair is implemented and locally verified, deployed as **development 3.1.0**, and narrowly live-observed: one successful **PAY-1 → page 229702** collection, the **PAY-2** no-reference Jira-only control, and one paired Collect + Refresh with evidence replacement, all on 2026-11-11 and recorded with their boundaries in [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md). The earlier **07/11/2026, 23:37:54** attempt on 3.0.0 returned **unavailable: Trusted Jira site metadata is unavailable; Confluence was not requested**, a live-observed prerequisite failure that led to [the investigation and implemented repair](TRUSTED_SITE_METADATA_INVESTIGATION.md). Target classification is unverified; Phase 2 remains incomplete; broad access, complete history, pagination, failure branches, repeated-run reliability and network-level behaviour remain unverified.

Updated 2026-11-07. The exact local manifest declarations below and a subsequent bounded local selected-page implementation were approved and applied. A subsequent separate approval authorized the development-only deployment, which succeeded as **3.0.0**; the later separately approved Jira upgrade succeeded. The subsequently separately approved optional Confluence connection also succeeded. No separate user authorization or live product-content read is approved. The [selected-page slice](CONFLUENCE_SELECTED_PAGE.md) adds explicit on-demand collection through mocked/testable transport, preserving Jira evidence, shared contracts and the grouped Jira view. The existing Jira installation is now metadata-verified at **development major 3 (Latest), Up-to-date**; exact minor/patch is not exposed in installation JSON. Target metadata contains exactly **read:jira-work** and **read:page:confluence**. The upgrade confirmation added only the Confluence read scope; the later optional Confluence connection succeeded with the exact two-scope confirmation, and readback lists Jira (Required), Confluence on the same installation. See [current verification results](../IMPLEMENTATION_STATUS.md); local tests do not establish live Confluence access. Forge's scope-driven **MAJOR_VERSION_RULE was explicitly approved for the successful development 3.0.0 deployment only**. See the current deployment receipt and next bounded live-test proposal in IMPLEMENTATION_STATUS.md.

**Historical investigation:** the earlier separately approved reliability investigation was accepted as concluded for now: repeated checks passed with 242 tests, but the original failure remained unexplained. Its [evidence report](TEST_RELIABILITY_INVESTIGATION.md) is preserved. The subsequent Confluence approval authorized local implementation only; any new validation failures are recorded separately, not presented as an explanation/fix of that original incident.

## Next item: Confluence collection

The Jira description reference proves only that a hyperlink appears in a collected description. Reading the target's content/version needs app access to Confluence. The local collector uses backend `api.asUser().requestConfluence`, preserving the invoking user's page/space access and app access rules. No saved API token, browser-session credentials or elevated `asApp()` reads are used.

The [Confluence v2 page endpoint](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/#api-pages-id-get), [page versions](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-version/#api-pages-id-versions-get) and [page-label endpoint](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-label/#api-pages-id-labels-get) use **read:page:confluence**. The first collector will retrieve only explicit same-site page IDs obtained from collected description references, after backend release/user/project validation and trusted site-origin validation. No site-wide page search is proposed.

Implemented local reads (transport mocked in tests; no live calls; IDs and cursors validated; fixed routes, never arbitrary target URLs):

- `GET /wiki/api/v2/pages/{pageId}?body-format=atlas_doc_format&include-labels=true&include-version=true`
- `GET /wiki/api/v2/pages/{pageId}/versions?limit=20`
- `GET /wiki/api/v2/pages/{pageId}/labels?limit=50`, with bounded cursor continuation.

All are read-only. The model retains returned page title, version, bounded plain text, labels, owner ID, evidence and collection time with explicit field availability. It retains partial/unavailable/denied/failed distinctions and pagination limits. A title, template, author, owner or link does not establish decision/requirement classification, approval or acceptance. Classification always stays unverified in this slice; approvers are not fetched. No Phase 4 claims/drift or Phase 3 score is implemented.

## Exact approved manifest change — deployed to development 3.0.0; Jira upgrade and optional Confluence connection complete; live collection pending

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

[Forge's app-compatibility documentation](https://developer.atlassian.com/platform/forge/app-compatibility/) describes required/optional Jira–Confluence compatibility. Adding the local declaration is not proof that the existing installation is connected to Confluence. This original local proposal did **not itself authorize** cloud changes. The later separately approved development deployment and Jira upgrade are recorded above. The optional Confluence connection was later separately approved and completed; separate user authorization and live collection still need their own explicit approval; no data edits are proposed.

**Scope sufficiency:** the three documented page-specific routes above require **read:page:confluence**, including page versions and page labels. No additional label/history/metadata scope is proposed. The distinct site-wide `GET /wiki/api/v2/labels` endpoint requires `read:label:confluence`; it is excluded. User/space permissions and app access rules still apply. A documented scope is not proof of installed access, actual response fields or complete history/labels. If a field cannot be collected, preserve that limitation explicitly; do not convert it to empty evidence or silently broaden scopes. No user-profile, approval, classification or other metadata endpoint is planned.

**Selected-page implementation, development deployment, Jira upgrade and optional Confluence connection complete; live collection pending:** collection/normalization/resolver/UI and mocked tests are implemented. The [slice report](CONFLUENCE_SELECTED_PAGE.md#deployment-installation-connection-and-next-live-test-proposal) records the successful deployment/upgrade and the successful optional Confluence connection and the bounded live test, whose 2026-11-07 attempt failed on the trusted-site prerequisite and whose 2026-11-11 retry, PAY-2 control and paired Collect + Refresh on 3.1.0 were observed and recorded with their boundaries. Apart from those observed cases, new functionality remains live-unverified; both unexplained test-failure episodes and later passes remain preserved. No additional scope, dependency, separate user authorization or live product-content read is approved. Broader multi-source orchestration, page aggregation and decision semantics remain pending.

Local collector/normalization/resolver/UI tests mock the Confluence transport. They cannot establish live access. Known missing app connection, ambiguous errors, denied page access and partial history/labels are tested without manufacturing live permission failures or changing page content. Existing page **229702** remains a possible later manual read case, not permission to fetch or edit it now; it was not fetched.

## Later Phase 2 access dependencies — not part of this approval

- **Bitbucket:** no authorized workspace/repository/authentication path is configured. The current [required-app compatibility model](https://developer.atlassian.com/platform/forge/app-compatibility/) supports Jira and Confluence; do not assume `requestBitbucket` works from the existing Jira installation. Select and verify a supported authenticated read transport and source boundaries before implementation. No API token/provider secret or repository is invented, and no Global Apps migration is proposed.
- **Teamwork Graph:** verify SDK support, the specific query/object scopes and tenant availability against the [current tutorial](https://developer.atlassian.com/platform/teamwork-graph/call-the-teamwork-graph-api/) and [scope reference](https://developer.atlassian.com/platform/teamwork-graph/scopes/). Docs contain older EAP wording alongside Preview guidance; no live availability or blanket scope approval is inferred. Do not add scopes or query organization-wide data in this step.
- **Forge Storage:** the [current KVS API](https://developer.atlassian.com/platform/forge/storage-reference/kvs/) requires **storage:app** and uses `@forge/kvs`. Neither scope nor package is added. First propose account/project/release partitioning, permission revalidation of every cached object, expiry/invalidation, bounded storage and failure behavior. Cached private content must not be served merely because project access still succeeds.

No Phase 2 source collector or persistence item should be marked complete simply because its typed contract or unavailable-source UI exists. Mark implementation, local fixture verification and deployed/live acceptance separately.
