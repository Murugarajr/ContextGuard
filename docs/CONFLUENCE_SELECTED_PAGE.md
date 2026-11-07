# Selected Confluence page evidence — local Phase 2 slice

Implemented locally on 2026-11-07 under the user's bounded approval. **Undeployed and live-unverified. Phase 2 remains incomplete.** Installed development **2.3.0** is unchanged. The approved manifest, dependencies, app ID, runtime, compatibility and modules were preserved. No cloud action, live API read or data edit occurred; page **229702 was not fetched**.

## Behavior and authorization

Within an issue's description references, choose a supported same-site reference and click **Collect selected page**. A single candidate is displayed directly, but still requires that explicit collection click. Selecting or opening a description reference does not fetch target content. **Refresh selected page** starts a new collection and immediately hides the previous result.

The `getConfluencePage` resolver accepts only release kind/ID, issue ID and page ID. It derives project/account/cloud context from Forge, checks Browse Projects and the selected release, and searches for that issue within the project/release. It re-extracts the supported hyperlink from the returned description, preserving literal **references / hyperlink-in-collected-description** semantics and occurrence provenance. Repeated references to the same page are merged before one page collection. Browser-supplied project/site/target URLs are not trusted.

The trusted origin comes from the existing, authenticated Jira project response's `self` URL. Its project path and HTTPS origin are validated; unavailable site metadata prevents Confluence collection. Existing Jira search fields are preserved, with **project** added to verify the returned issue's project. Version/epic scope validation is shared without changing existing release queries or access requirements. Index lag remains possible: an API retrieval timestamp does not prove the description or membership is current in Jira's index.

Confluence uses backend `api.asUser().requestConfluence` and fixed `route` templates. Runtime `getAppContext().installation.contexts` is inspected without an API probe. A complete recognized installation list with Jira for this cloud and no Confluence connection supports **not-connected**. Missing/older/ambiguous runtime metadata stays **unknown**; a subsequent API response is interpreted on its own merits. See [Forge's runtime context API](https://developer.atlassian.com/platform/forge/runtime-reference/app-context-api/).

Only these Confluence routes are used:

```text
GET /wiki/api/v2/pages/{pageId}?body-format=atlas_doc_format&include-labels=true&include-version=true
GET /wiki/api/v2/pages/{pageId}/versions?limit=20[&cursor=...]
GET /wiki/api/v2/pages/{pageId}/labels?limit=50[&cursor=...]
```

The approved page query retains its expansion parameters. Labels are normalized from the dedicated labels route so their pagination and failures have independent provenance; the embedded expansion is not assumed complete. No search, profile, approval, classification or other metadata endpoint is called. No page links or embedded media in collected content are followed.

## Evidence states and bounds

The selected-page model (`ConfluenceCollection`) keeps the revalidated Jira reference separate from page, labels and versions evidence. Successful responses retain Confluence source, page ID, canonical evidence path, endpoint and collection time. Failures retain attempt time, without inventing a successful collection time.

| Observation                                                                    | Representation                                                                                      |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| User has not requested collection                                              | UI **not requested**; no Confluence calls                                                           |
| Trusted site metadata unavailable                                              | Page unavailable; labels/history not requested                                                      |
| Runtime explicitly reports no same-site connection                             | Page unavailable/not-connected; no Confluence calls                                                 |
| HTTP 401 or SDK authentication-required error                                  | Unavailable/authentication-required; no assumption about which consent/token condition caused it    |
| HTTP 403                                                                       | Denied; no inference about a specific permission, app connection or access rule                     |
| HTTP 404                                                                       | Unavailable/not-found-or-inaccessible; cause remains ambiguous                                      |
| HTTP 429, other HTTP failure or transport exception                            | Failed, with a safe reason; no error-body/customer-content logging or automatic retry               |
| Successful empty metadata list                                                 | Available `items: []` if pagination is known; only the returned visible response is described       |
| Missing/malformed list response                                                | Unavailable; no invented empty list                                                                 |
| Invalid entries, duplicates, limits, unknown pagination or failed continuation | Partial, with retained observations, actual successful response times, reasons and coverage         |
| Jira/reference validation rejects the request                                  | Separate request-level denied/unavailable/failed state; it does not diagnose Confluence permissions |

Page fields retain missing/malformed states: title, version number, owner ID, version time and text. Explicit owner null is separate from an absent owner and is displayed as **Explicit null returned**, without inferring owner absence. Blank label/title/owner strings are malformed. Page text is extracted from ADF and React-escaped; HTML is never rendered. Empty text is known only from successfully inspected document evidence. A title, owner, template or hyperlink never establishes a decision, requirement, approval or implementation relationship. **Classification stays unverified.**

Collection limits:

- **One selected page per operation**, no bulk/background collection or cross-operation cache.
- **At most five Confluence GETs:** one page read, up to two label pages, up to two version pages. A failed page read prevents metadata requests.
- **50 labels per response / 100 maximum**; **20 versions per response / 40 maximum**. Unique entries are counted after deduplication. Malformed/omitted data is explicit.
- Continuations accept only the same origin, same page and metadata route, with a validated cursor. API-relative `/api/v2/...` pointers are supported, but requests are reconstructed through fixed `/wiki/api/v2/...` routes. Unsafe, ambiguous or cyclic pointers stop collection as partial; no arbitrary URL is followed.
- **1,000,000 response characters** before JSON parsing, **200,000 ADF JSON characters**, then **20,000 text characters / 1,000 elements / depth 24**. Forge materializes the response before the parse-size check; this is not a streaming/network-memory bound.
- Metadata `hasMore` can be **true, false or unknown**. A bounded response, including an API report of no further visible entries, is not a complete audit-history claim. Separate page/metadata reads are not an atomic snapshot.

Changing release, issue, page or reference provenance clears the selected-page observation. Returning A → B → A does not resurrect old evidence. Generation guards reject older overlapping responses and completions after unmount, Jira refresh or pagination replacement. A failed refresh displays no old page evidence as fresh. An already dispatched Forge invocation cannot be canceled by this UI; its superseded result is ignored.

The existing Jira issue table and exact-label/null-resolution blocker rule remain independent. The grouped context map explicitly says Confluence is **not requested in that view** and directs users to individual references; it does not aggregate these selected-page observations or turn them into release conclusions.

## Local verification and files

All Confluence transport is mocked in tests. Coverage includes the three exact routes and invoking-user credentials; safe status/SDK failures; known and unknown runtime connection evidence; backend project/release/issue/reference validation; repeated-reference deduplication; missing, malformed, blank, empty and partial evidence; text/response/item/page limits; safe and ambiguous continuation links; cycle detection; source times; selection/refresh/pagination replacement; overlapping responses and unmount; and PAY-style Jira/blocker operation when Confluence is unavailable. Current commands/results are recorded in [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md).

New implementation files:

- `src/shared/types/confluence.ts`
- `src/backend/collectors/confluence.client.ts`
- `src/backend/collectors/confluence.collector.ts`
- `src/frontend/hooks/useConfluencePage.ts`
- `src/frontend/components/ConfluencePageDetails.tsx`

Integration changes:

- `src/backend/collectors/jira.client.ts`, `jira.collector.ts`, `jira.types.ts`; `src/backend/permissions/accessControl.ts`; `src/backend/resolvers/context.resolver.ts`; `src/index.ts`.
- `src/shared/context/descriptionReferences.ts`, `releaseContext.ts`; `src/shared/types/context.ts`.
- `src/frontend/App.tsx`; `components/DescriptionReferences.tsx`, `IssueContextDetails.tsx`, `ContextMap.tsx`; `styles/global.css`.

Tests/fixtures:

- New `tests/fixtures/confluence.ts` and `tests/resolvers/confluence.client.test.ts`, `confluence.collector.test.ts`, `confluence.resolver.test.ts`.
- New `tests/frontend/useConfluencePage.test.tsx`, `ConfluencePageDetails.test.tsx`, `AppConfluence.test.tsx`.
- Updated `tests/resolvers/jira.client.test.ts`, `releaseContext.test.ts`; `tests/frontend/DescriptionReferences.test.tsx`, `ContextMap.test.tsx` for the new field/dependency and source-state semantics. No tests were disabled or assertions weakened.

The first full run exposed a legacy description-reference test importing the newly nested bridge-using component without a bridge mock. The test boundary now mocks that dependency. A focused new test also demonstrated ambiguity with two `rel="next"` links; the parser now rejects that response before following either pointer. These are changes in this increment, **not an explanation or fix for the earlier unexplained default-run failure**. That prior investigation is accepted as concluded for now; its evidence and limitations remain preserved.

Actual completed validation (Node **24.22.2**, `.venv` active, default worker settings/timeouts unchanged):

| Check                                                          | Exit | Result                                                                                                          |
| -------------------------------------------------------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| Expanded focused collector/transport/resolver/hook/UI suite    | 0    | 87 tests / 7 files at that checkpoint                                                                           |
| Final request-state refinement suite                           | 0    | 19 tests / 2 files                                                                                              |
| Earlier complete default `npm run check`                       | 0    | 321 tests / 20 files, lint/format/TypeScript/build                                                              |
| Subsequent complete default run after four request-state cases | 1    | 288 passed / 37 failed, 15 unhandled errors; four 5-second timeouts followed by query/assertion/render failures |
| Affected three-file recheck                                    | 0    | 43/43, zero unhandled errors                                                                                    |
| Latest complete default `npm run check`                        | 0    | **325/325 / 20 files**, zero unhandled errors; lint/format/TypeScript/build passed                              |
| Separate `npm run build`                                       | 0    | TypeScript/Vite, 260 modules                                                                                    |
| Local full `@forge/manifest` validation                        | 0    | `success: true`, `errors: []`; manifest/package/lockfile/runner hashes preserved                                |

The four timed-out cases were the existing App reference-pagination/refresh case, both new App Confluence integration cases, and the new reference-selection/pagination UI case. All fifteen unhandled exceptions in that run were `releases.find` render errors. This run's full log, all 37 failing headers, error inventory and subsequent successful logs are retained in `.cache/confluence-local-verification-2026-11-07/`. The cause of the timeout/secondary-failure chain is not established; no speculative repair, concurrency cap, timeout increase, skipped full-suite test or error suppression was applied. Latest passing checks are bounded evidence, **not consistent-execution or comprehensive-reliability proof**. Final formatting/diff results and exact retained log names are in [the validation summary](../.cache/confluence-local-verification-2026-11-07/verification-summary.json).

## Scope, compatibility and remaining gaps

The documented scope for [page retrieval](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-page/#api-pages-id-get), [page versions](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-version/#api-pages-id-versions-get) and [page labels](https://developer.atlassian.com/cloud/confluence/rest/v2/api-group-label/#api-pages-id-labels-get) is **read:page:confluence**. No extra labels/history/profile scope is added. Scopes do not establish a connection, user permission, API field availability or app-access-policy allowance. Unavailable metadata stays unavailable.

The approved [compatibility model](https://developer.atlassian.com/platform/forge/app-compatibility/) is same-site, **Jira required / Confluence optional**. Connection and consent remain separate cloud actions. The [migration guide](https://developer.atlassian.com/platform/forge/migrating-a-forge-app-to-support-multiple-atlassian-apps/) documents restrictions on reverting compatibility while installations exist and paid-only Marketplace listings for this model. No listing, subscription or billing change is proposed here. The new scope creates a major-version boundary; the existing **MAJOR_VERSION_RULE remains unapproved**.

Remaining local limits include bounded/non-atomic metadata, inherited Jira index and description-extraction limits, conservative handling of unsupported pagination formats, no server cancellation of superseded invokes, and no exhaustive race/timeout/resource testing. Longer Jira cursor cycles and changing-page/permission scenarios remain tracked. No classifier, broad multi-source orchestration, context-map page aggregation, Bitbucket, Teamwork Graph, snapshots, scoring, drift, Rovo, MCP or writes were implemented.

**All new live acceptance is pending:** actual optional-app connection metadata, current-user authorization, Confluence response/body/label/history field parity, real pagination/errors, page selection/navigation/refresh and Jira regressions on the new build. Prior 2.3.0 hyperlink extraction observations remain separate; they do not verify target-content collection. Existing Phase 1 epic, permission/error, multi-page, empty-release, missing-evidence, raw-field-parity and refresh-failure gaps remain open.

## Next cloud-action proposal — not executed or authorized

After passing local checks, the next proposal is to **explicitly approve MAJOR_VERSION_RULE and deploy the current build only to the existing Forge development environment**. The build includes the earlier approved local Jira context/map work and this Confluence slice. No resulting version is assumed.

**Conditional proposal only:** the latest checks pass, but default-suite consistency remains unresolved after the saved timeout run. This is not an unqualified deployment recommendation; review that limitation before approving a cloud step. No approval is requested or inferred by this document.

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source /Users/ohm/.nvm/nvm.sh
nvm use 24
source .venv/bin/activate
npm run build
./node_modules/.bin/forge deploy --environment development --approve MAJOR_VERSION_RULE
```

The `--approve` flag would acknowledge the known rule **only after new explicit approval**; it has not been run. [Forge's deploy documentation](https://developer.atlassian.com/platform/forge/cli-reference/deploy/#pre-approval) documents this acknowledgment. Pre-deployment checks remain enabled; `--no-verify` is not proposed. No installation/upgrade, connection, consent, live API read or data edit is included. Stop if any additional approval/change is required. Installation/connection/consent and live-read verification would require their own concrete proposal after the actual deployment result is known.
