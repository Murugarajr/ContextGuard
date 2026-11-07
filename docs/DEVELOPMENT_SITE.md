# Forge development site: setup record and Phase 1 verification

Reconciled **2026-11-07** against [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md). Site **contextguard-dev.atlassian.net**, registered app **ec18e41f-f0a3-47ca-82c7-2c149df539f0**, existing Jira installation in Forge **development**, current deployed version **2.3.0**, only **read:jira-work**. No new setup, deployment or installation is needed for the pending checks.

**Phase 1 implementation is complete; live acceptance is partially complete.** Its foundation has local fixture coverage, and the fix-version happy path is live-verified for Atlas Payments v4.2 in PAY. The user verified release discovery/selection, live retrieval/rendering of PAY-1/PAY-2, and refresh success; the later screenshots show two visible issues on one retrieved page. These are user reports/supplied screenshots, not assistant-controlled browser or raw-resolver observations. Do not label all Phase 1 scenarios live-verified.

The last recorded local suite passed **216 tests across 10 files**, with Jira/bridge calls mocked; build/TypeScript/ESLint/Forge lint and formatting passed at the recorded implementation/deployment checks. They are not deployed-browser checks and were not rerun by this documentation review. The original installation-time readback was `Up-to-date`; no fresh readback is asserted here. Detailed dated receipts remain in implementation status.

Use [the read-only Phase 1 checklist](PHASE1_READ_ONLY_VERIFICATION.md) and [consolidated evidence record](../IMPLEMENTATION_STATUS.md#consolidated-phase-1-manual-verification--2026-11-05). The single-release refresh/reset/reselection happy path and both table issue-key controls opening their corresponding Jira issues are live-verified on the user's reports. Exact navigation URLs and tab behavior remain unreported. The user now confirms iframe identification through its document, div#root and h1 ContextGuard, plus selected `_ctx_…` console/settings with no messages visible at capture. The served entry-script/CSS 200 rows and supplied static excerpts are bounded observations recorded below. Full resource/build identity, parent-frame/runtime bridge review and credential-boundary acceptance remain inconclusive. Symbol-by-symbol SDK tracing is no longer requested; no unreported search is marked complete. No assistant-controlled browser observation is claimed. Never report placeholders or expected local filenames as served evidence, and do not paste credentials.

**Later phases:** Phase 2 is partially implemented (Jira-only context/reference evidence); broader Jira fields, Confluence/Bitbucket/Teamwork Graph collectors, aggregate types, source degradation, persisted snapshots and context map remain pending. Phase 3 is partially implemented (one label-based blocker rule); linked blockers, the other rules, general findings orchestration and scoring remain pending. See the [current phase status](../IMPLEMENTATION_STATUS.md#phase-status-reconciliation--2026-11-07). This is documentation only; existing read:jira-work, development installation, data and deployment are unchanged.

Sections 1–6 below retain setup commands as **historical/reference material**, not actions for this verification task. Do not repeat login, provision, register, install, update dependencies or deploy. No setup permission/terms workflow is being requested now.

The workflow below follows Atlassian's [demo development-site guide](https://developer.atlassian.com/platform/forge/provision-a-demo-development-site/), [`site provision` reference](https://developer.atlassian.com/platform/forge/cli-reference/site-provision/), [getting-started guide](https://developer.atlassian.com/platform/forge/getting-started/), and [`register` reference](https://developer.atlassian.com/platform/forge/cli-reference/register/), checked on 2026-11-03.

## 1. Prepare the local CLI

```sh
cd /Users/ohm/Documents/projects/sbox/ContextGuard
source .venv/bin/activate
node --version
npm exec forge -- --version
npm exec forge -- site --help
npm exec forge -- install --help
```

The project now uses Forge CLI 15.0.0, and Node.js 24.22.2 is available through nvm. Run `nvm use 24` before the commands above. CLI 15 requires Node.js 22.23.4+ or 24.22.1+ (its package also permits newer supported majors). For a fresh setup that needs a CLI update:

```sh
source .venv/bin/activate
npm install --save-dev @forge/cli@latest
npm exec forge -- --version
npm exec forge -- site --help
```

Keep the updated lockfile. Follow the current documentation if requirements change. Installing a newer Forge CLI without its required Node version is not a supported workaround.

## 2. Authenticate — user action required

Completed for this checkout. The instructions below are for a new CLI login; an already authenticated session does not need to repeat them.

Create or sign in to your Atlassian account. Follow the [Forge token instructions](https://developer.atlassian.com/platform/forge/getting-started/#log-in-with-an-atlassian-api-scoped-token) and enter the credentials directly in the CLI:

```sh
npm exec forge -- login
```

Choose your own analytics preference. Do not pass an API token as a command-line argument or store it in the app. The assistant should stop here until you confirm authentication is complete.

## 3. Use the selected development site

The installation target is **contextguard-dev.atlassian.net**, supplied by the user on 2026-11-04. No new site is needed for this setup. The following provisioning command is retained for reference when creating a different demo environment:

```sh
npm exec forge -- site provision
```

The CLI requests a demo site, or returns your existing active demo site. Use the actual site URL returned by Atlassian. The site comes with seeded Jira, Confluence, Jira Service Management, and Rovo data. The guide states that it is active for 90 days by default. If provisioning continues, rerun the same command to check its state. If the pool is full, retry later; no replacement URL should be invented.

## 4. App registration — completed

The user registered `contextguard` in the **ContextGuard Development** Developer Space and accepted the displayed terms. The registered app ID is `ec18e41f-f0a3-47ca-82c7-2c149df539f0`, persisted in `manifest.yml`. Do not rerun registration for this app. The command below is retained only as a reference when intentionally creating a separate app:

```sh
npm run forge:register
```

Registration creates a new app identity and updates the manifest. Repeating it for the current checkout would disconnect this checkout from its existing app identity.

## 5. Validate and deploy the development environment

Historical foundation check on 2026-11-04: `npm run check` passed with 43 tests and development deployment succeeded as **2.0.0**. The first packaging attempt exposed `noEmit: true`; this was corrected while preserving `tsc --noEmit` for checks. Later separately approved deployments were **2.1.0**, **2.2.0**, and current **2.3.0**. The latest recorded implementation suite has 216 mocked tests; the 2.3.0 deployment reran build/TypeScript and Forge lint, not the whole suite. No deployment was performed for this documentation reconciliation.

Commands below are reference only for a future separately approved implementation/deployment, not this read-only verification plan:

```sh
npm run check
npm run forge:lint
npm run forge:deploy
```

Record actual results in `IMPLEMENTATION_STATUS.md`. Deployment uploads the code to Forge but does not create a site or install the app.

## 6. Installation — completed with explicit approval

Completed on 2026-11-04 with explicit user approval for the then-deployed **2.0.0** foundation build, the exact target site, and only `read:jira-work`. Later minor deployments used that existing installation without install/upgrade commands. The command below records the installation workflow; do not repeat it:

```sh
npm run forge:install
```

The script explicitly targets `contextguard-dev.atlassian.net` using `--site`, the development environment, and Jira. It does not use automatic demo-site selection. Do not combine `--demo-site` with `--site`. Consent was accepted only for the approved `read:jira-work` scope. Pause for user approval if any additional permissions are required.

The CLI reported installation success. `forge install list --json` confirmed installation ID `4fa8fd7c-25c8-4f4a-94b2-57f6bf30f0c3`, environment `development`, product `Jira`, major version `2 (Latest)`, and status `Up-to-date`. The CLI's production-site warning referred to the tenant; the Forge environment remained development. No staging or production Forge installation was performed.

## 7. Verify Phase 1 on the actual site

| Check                                                 | Implementation/local status                                                         | Actual live evidence / remaining boundary                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forge page, resource, resolver and configuration      | Implemented; local checks passed                                                    | Development deployment/install receipts complete; current deployed 2.3.0. Page/Dev badge/project navigation reported by user                                                                                                                                            |
| Fix-version discovery/selection                       | Implemented and fixture-tested                                                      | **Live-verified:** Atlas Payments v4.2, Unreleased, selected in PAY                                                                                                                                                                                                     |
| Selected-version issue retrieval and fields           | Implemented and fixture-tested                                                      | **Live-verified:** PAY-1/PAY-2 and expected summaries/types/statuses/owners rendered. This establishes the successful end-to-end read path; not raw field/transport parity or every possible field                                                                      |
| Refresh issues                                        | Implemented; local replacement/race/failure tests                                   | **Success outcome live-verified:** 2.2.0 interaction report and 2.3.0 issue-refresh screenshots collected **05/11/2026, 10:29:07**. The later release-list reselection is recorded separately; failure/stale behavior remains unverified live                           |
| Empty selector                                        | Implemented/tested                                                                  | Historical **No releases found** live observation. This does not verify an empty selected release                                                                                                                                                                       |
| Refresh release list                                  | Implemented; local refresh/retry lifecycle                                          | **Single-release happy path live-verified:** clears selection/old table, Atlas Payments v4.2 · Unreleased available exactly once, reselection retrieves PAY-1/PAY-2; resulting time 05/11/2026, 11:07:47, critical PAY-1 finding retained. Other branches unverified    |
| PAY-1/PAY-2 issue-key buttons in table                | Implemented; local navigation test                                                  | **Both live-verified:** the user clicked each Issue-column control and it opened the corresponding Jira issue. Not evidence buttons. Exact URLs and same-tab/new-tab behavior not reported                                                                              |
| Current deployed console and frontend secret boundary | Earlier local scan/source-config/build review remain separate from browser evidence | **Bounded observation:** user identified iframe by document/div#root/h1 ContextGuard, selected its `_ctx_…` context with reported settings and no messages visible at capture 05/11/2026, 11:08:11. Served assets, parent/bridge and credential boundary remain pending |
| Epic root/immediate child retrieval                   | Implemented and fixture-tested                                                      | **Unverified live**; requires an already-existing accessible PAY epic. Do not create one                                                                                                                                                                                |
| Permission filtering/denied access/API errors         | Implemented and fixture-tested                                                      | **Unverified live**; admin-user success does not verify issue-security filtering or denial. Do not change permissions/users, revoke consent, inject failures or flood APIs                                                                                              |
| Multi-page retrieval                                  | Implemented and fixture-tested                                                      | **Unverified live**; current evidence is two visible issues on one page, not continuation. Use only naturally available existing data; no new issues or smaller-page deployment                                                                                         |
| Empty selected release                                | Implemented and fixture-tested                                                      | **Unverified live** unless an existing accessible empty version/epic is available. Do not create a version or move/unlink issues                                                                                                                                        |

**Optional diagnostic, not a missing core implementation:** independent raw resolver traces/statuses have not been inspected. Successful selected-version issue display already establishes the reported backend read path. Trace inspection is distinct from raw API parity, console review, frontend secret-boundary review and live failure/permission tests. The historical empty `forge logs` output proved none of these.

**Release-list verification, user's explicit manual confirmation, 2026-11-05:** the selection and old issue table cleared on Refresh release list; **Atlas Payments v4.2 · Unreleased** appeared exactly once; reselection retrieved PAY-1/PAY-2, collection time **05/11/2026, 11:07:47**, with the critical PAY-1 blocker retained. This verifies only that single-release reset/reselection happy path, independently of the scoped Console observation below. Both table-key checks are now separately confirmed in the next paragraph. Parent-frame/bridge review, served assets and credential boundary remain pending, as do epic retrieval, permission/errors, multi-page retrieval and an empty selected release.

**Table issue-key navigation, user's explicit manual confirmation, 2026-11-05:** clicking **PAY-1** in the table's Issue column opened the corresponding PAY-1 Jira issue; clicking **PAY-2** there opened the corresponding PAY-2 Jira issue. **Both checks are live-verified for those controls.** The user explicitly distinguishes them from evidence buttons. Exact URLs and same-tab/new-tab behavior were not reported; neither is inferred from expected checklist routes. This adds no evidence/source/Confluence navigation, destination-field or reference-selection verification. See [the precise record](../IMPLEMENTATION_STATUS.md#table-issue-key-navigation--pay-1-and-pay-2-live-verified-2026-11-05).

**Latest consolidation:** the same five functional checks above remain complete. The user additionally confirms identifying the ContextGuard Forge iframe through its **document, div#root and h1 ContextGuard**, selecting its **_ctx_…** context, Selected context only enabled, all levels enabled and empty text filter. No console messages were visible at capture; collection time **05/11/2026, 11:07:47**, critical PAY-1 blocker preserved. No new served filenames/content, exact navigation URLs/tab behavior, parent-frame/bridge or security pass is established. The next guided browser checkpoint is the Sources → Page file list for that frame; browser results, local build/source/configuration evidence and inconclusive items are explicitly separated in implementation status. Credential-boundary guidance follows only after actual served resources are identified.

**Bounded deployed-browser observation, user's report:** capture **05/11/2026, 11:08:11**, previously identified ContextGuard `_ctx_…` context selected, all console log levels enabled and text filter empty; Selected context only was enabled and is reconfirmed in the user's latest report. **No messages visible in that selected context at capture time.** ContextGuard displays Atlas Payments v4.2, Unreleased; 2 visible issues, 1 page; collection time **05/11/2026, 11:07:47**; 2 evaluated, 0 not evaluated, with the critical unresolved PAY-1 finding still displayed. The console-only observation does not itself verify an interaction, table navigation, parent/bridge review, served-asset identity or credential boundary; the explicit release-list confirmation above is separate evidence for that happy path. It does not extend the separately recorded reference-feature evidence or prove absence of secret exposure. See [the bounded evidence record](../IMPLEMENTATION_STATUS.md#bounded-deployed-app-context-console-observation--reported-capture-2026-11-05-110811).

No authenticated browser is connected to the assistant. All remaining manual instructions and pass/fail/inconclusive criteria are in [PHASE1_READ_ONLY_VERIFICATION.md](PHASE1_READ_ONLY_VERIFICATION.md). Report actual observed actions/results only. If an existing scenario is unavailable under current data/permissions, leave that branch unverified live and state why; do not manufacture data or access conditions. Phase 1 retains pending verification/sign-off rather than being labelled wholly live-verified.

**Asset-discovery progress:** Sources-tree observations are the truncated `_ctx_…` entry and visible JS/CSS basenames, without readable HTML. On 2026-11-06, the user reports Network rows **index-CnWAcdwK.js — 200 — script**, **index-NztM-Td8.css — 200 — stylesheet**, and **no matching row** for **index-Dcm2Ikgd.js**. The user subsequently reports **JavaScript/code visible** in the entry-script Response view. This establishes reported readability only. The chunk remains unobserved/unreviewed; no missing file or failure is inferred. CSS content, cache/origin, frame/initiator association, HTML relationships, byte/build equality and credential boundary are not established. The user separately reports **0 matches** for **FORGE_API_TOKEN**, **0 matches** for **FORGE_EMAIL**, **0 matches** for **apiToken**, **0 matches** for **api_key**, **0 matches** for **private_key**, **0 matches** for **BEGIN PRIVATE KEY**, **0 matches** for **Authorization**, **0 matches** for **Bearer followed by one space** and **0 matches** for **Basic followed by one space** in the entry-script current-file searches; the user additionally reports **4 matches** for **password**, with the first supplied excerpt classified as **input/form handling** (HTML input-type keys and boolean flags, including `password: !0`), and the second supplied excerpt also classified as **input/form handling** (node/type checks for text-like inputs, textarea and editable elements). The user supplied match **3 of 4**, classified as **URL validation/property access**: the condition reads parsed URL username/password properties and rejects URLs containing either, as well as non-HTTPS URLs. No credential value appears in this supplied excerpt; no runtime or whole-application security conclusion is inferred. The user supplied match **4 of 4**, also classified as **URL validation/property access**: the site-origin check rejects non-HTTPS URLs, embedded username/password, a non-root path, query or fragment. No credential value appears in this excerpt. All four supplied password-match excerpts are now classified (two input/form-handling and two URL-validation occurrences); this does not establish runtime safety or absence of credentials elsewhere. No credential value appears in the supplied excerpts and no broader security conclusion is inferred; these complete the ten planned literal-marker searches for this entry script only, not proof of absent credentials or a full content review. No search timestamp is inferred. The user reports **2 matches** for the literal **getReleaseIssues** in the same entry-script current-file search. The user subsequently supplied one occurrence showing `Ao` called with the literal resolver name and an object containing **release** (a variable) and **nextPageToken** (a property reference). No runtime values or credential literals appear in the supplied call. The release variable’s contents and the helper’s implementation are not shown in that call-site excerpt. The surrounding excerpt includes an active-generation guard, issue-ID deduplication and coverage merging; this is static excerpt inspection only, not live verification of pagination, races, request contents or bridge behavior. The user then supplied a distinct occurrence calling `Ao` with **release: { kind, id }**, followed by active-generation-guarded success/error handlers. No pagination argument or credential literal appears in this call excerpt. Both supplied call sites are now inspected as static excerpts; their runtime values and runtime bridge behavior remain unverified by this review. No Find-bar occurrence numbering, pagination success, stale-response success or credential-boundary pass is inferred. The user subsequently reports **1 match** for **function Ao** in the same entry-script current-file search. The user then supplied the **Ao** definition: it awaits **pa.invoke(name, payload)**, unwraps an optional **body** envelope, maps an invocation exception to a fixed **UPSTREAM_ERROR** message, throws a client error for an unsuccessful result, and returns **data** for success. No direct HTTP request construction or credential value appears in this excerpt. This is static supplied-excerpt evidence only; the **pa** binding is not shown in that helper excerpt, and runtime response contents and bridge behavior remain unreviewed. It is not a credential-boundary pass. The user reports **1 match** for literal **pa =** in the pretty-printed entry-script current-file search. The user then supplied **var pa = J0();**. This statically binds **pa** to the return value of **J0()**. No credential value appears in this assignment; the factory’s exports, module identity and runtime behavior were not shown by that assignment alone. This agrees with the earlier local locator without proving local/served byte equality. The user reports **1 match** for literal **function J0** in the same entry-script current-file search. The user then supplied the **J0** definition. The assistant classifies it as a **module re-export wrapper**: an initialization guard populates **qs**, marks it as an ES module, defines named exports and re-exports several other module factories via **\__exportStar**, then returns **qs**. No credential value or invoke implementation appears in this supplied excerpt. The module re-export structure is reviewed; exact invoke provenance, runtime behavior and the credential boundary remain inconclusive. **Review disposition — 2026-11-07:** stop the symbol-by-symbol trace at the inspected module re-export wrapper. No result was reported for the proposed **invoke =** search; it is not completed or required to continue documentation/planning. No credential value was observed in the supplied excerpts, but full frontend credential-boundary acceptance remains **inconclusive**. Parent-frame/runtime bridge review, document/CSS content, the unobserved chunk and full module/build identity remain unresolved. No further browser step is requested by the current phase-status review. See [the actual evidence](../IMPLEMENTATION_STATUS.md#consolidated-phase-1-manual-verification--2026-11-05).

## 8. Separate reference-feature tracking and boundaries

The Jira-description reference increment is separately tracked in [implementation status](../IMPLEMENTATION_STATUS.md#post-edit-screenshot-observations--2026-11-05-collected-102907). Actual post-edit screenshots already show PAY-1's one reference to page 229702, PAY-2's zero-reference control, literal basis/time and uncollected/unverified-target disclaimers. Preserve that narrow evidence without marking multiple-reference selection/deduplication, source/target navigation, unavailable/partial/unsupported evidence or all-other-field preservation verified. It is not a Confluence content collector, decision classification, approval or readiness verdict. No Confluence target interaction is needed for the Phase 1 table-key checks.

The historical [manual data guide](PHASE1_MANUAL_DATA.md) records setup that is already complete. Do not recreate or edit version 10000, PAY-1, PAY-2 or the Confluence page. This reconciliation/planning task performs no code, deployment, dependencies, scopes, installation, data, subscription or permission changes. The landing support draft stays unsubmitted. The remaining browser checks await actual results; no full Phase 1 sign-off is implied by the verified release-list happy path.
