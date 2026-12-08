# Local test reliability investigation — 2026-11-07

**Update 2026-11-12: the cascade in these failures has been explained as an amplifier and fixed; the trigger has not.** A queued-mock leak in `tests/frontend/App.test.tsx` turned one slow, timed-out test into failures across the rest of the file. That leak was reproduced, fixed in commit `5a98545` and verified by forced timeouts. What made the first test slow remains unexplained, and Episode A's first failure was never captured. No root cause is claimed. See [Follow-up 2026-11-12](#follow-up-2026-11-12-cascade-amplifier). The 2026-11-07 text below is kept as the original record.

**Outcome (2026-11-07): the original failure was not reproduced. No demonstrated application, test or runner defect was fixed. The exact default test command passed twice, and `npm run check` passed without a concurrency or timeout workaround. The original root cause remains unresolved.**

This investigation was local only. Development **2.3.0** remains the unchanged installed baseline. The approved local manifest, app ID, runtime, modules, compatibility, dependencies and lockfile were preserved. No Confluence collector, API read, deployment, installation/upgrade, connection, consent, permission change or data edit occurred. Page **229702 was not fetched**. Phase 2 remains incomplete; undeployed functionality remains live-unverified.

## Evidence preservation and the original failure

The retained original validation artifacts were the **successful two-worker** JSON report and its short console log, not a full log of the failed default run. They were copied without changing the originals. The original failed output was not redirected to a file, and the available tool transcript is truncated.

Confirmed original result: **exit 1; 203 passed / 39 failed tests; 9 passed / 5 failed files; 16 unhandled errors**. ESLint and formatting had passed. Surviving excerpts show a React render exception:

```text
TypeError: Cannot read properties of undefined (reading 'find')
  at ProjectPage (src/frontend/App.tsx:27:28)
  const release = releases.find(...)
```

The following App test names occur in surviving stderr/error-attribution excerpts. These are **not a recovered list of all 39 assertion failures**:

- removes a displayed finding when a full refresh returns unavailable resolution evidence
- failed refresh (UPSTREAM_ERROR) displays neither prior evidence nor a new collection time, and recovers
- failed refresh (bridge) displays neither prior evidence nor a new collection time, and recovers
- keeps prior coverage partial when loading the next page fails
- loads additional release pages without reloading completed source lists
- shows a UPSTREAM_ERROR issue-fetch failure instead of an empty issue list
- shows an empty issue list without claiming the release is safe

**Unavailable original evidence:** the complete 39-test failure inventory, identities of all five failed files, assertion/timeout messages, and individual inventory of all sixteen unhandled errors. Do not assume all sixteen errors were identical or label the missing failures as timeouts, crashes or OOM. New successful runs cannot reconstruct that missing inventory.

Raw artifacts, exact command arrays, logs, JSON reports, resolved configuration, error inventories and resource samples are preserved locally in **`.cache/test-reliability-2026-11-07/`** (Git-ignored). Start with [the machine-readable summary](../.cache/test-reliability-2026-11-07/summary.json) and [the original-evidence note](../.cache/test-reliability-2026-11-07/original-evidence.md). The capture scripts also remain there; they write diagnostics only and do not alter tests or runner settings. Original copies remain under `/private/tmp/contextguard-test-investigation-20261107/`.

## Actual runner and environment

- Node **24.22.2**, Darwin **25.6.0**, local Node architecture **x64**, **8** CPUs / available parallelism **8**, **16 GiB** physical RAM; `.venv` activated for commands.
- Vitest **5.1.0**; resolved default pool **forks**, **maxWorkers 7**, file parallelism enabled, **isolate true**. Fourteen workers spawned over a complete run means one per file, not fourteen simultaneous workers.
- Test timeout **5,000 ms**; hook and teardown timeouts **10,000 ms**; max concurrency **5** for concurrent tests, but no concurrent test declarations were found.
- `clearMocks: true`, `mockReset: false`, `restoreMocks: false`, `unstubEnvs: false`, `unstubGlobals: false`; global environment `node`, with explicit `jsdom` file annotations for UI tests.
- Parent `CI`, `NODE_ENV`, `NODE_OPTIONS`, `VITEST_MAX_THREADS`, `VITEST_MIN_THREADS`, `VITEST_MAX_WORKERS`, `VITEST_POOL`, `VITEST_SEGFAULT_RETRY` and `UV_THREADPOOL_SIZE` were unset. No full environment or credentials were captured.
- The installed runner computes run-mode workers as `max(availableParallelism() - 1, 1)`; the resolved configuration was captured directly through `createVitest` and again by the diagnostic reporter. The repository configuration supplies only the environment and test include pattern.

Early resource samples showed extreme contention: the first successful default reproduction's one-minute load ranged **154.85–256.12** on eight available CPUs. Its slowest test took **4,524 ms** against the unchanged 5,000 ms timeout. Some samples reported very little free memory, but no OOM event, killed worker or worker crash was recorded. These measurements establish contention, not resource exhaustion as the cause of the original failure.

After the user's resume, later exact default runs had sampled one-minute loads around **6.79–8.43** and finished in **6.16 s / 7.61 s**, compared with **70.27 s** for the earlier instrumented default run. The earlier default run also passed under high load. Timing, cache/order and environmental changes limit causal comparison; this was not a controlled stress experiment. No synthetic load or live failures were introduced.

## Bounded reproductions and inspection

All runs were sequential to avoid adding competing test jobs. The initial reproduction retained default test scheduling, adding only presentation/diagnostic reporters. The final two default repetitions used the exact **`npm test`** command without reporter or worker overrides.

| Run / test selection                                     | Exit | Passed / failed | Unhandled errors            | Evidence                                                                 |
| -------------------------------------------------------- | ---- | --------------- | --------------------------- | ------------------------------------------------------------------------ |
| Original default validation, historical                  | 1    | 203 / 39        | 16                          | Incomplete original output; inventory limitation above                   |
| Retained original `--maxWorkers=2` comparison            | 0    | 242 / 0         | No unhandled error reported | Original preserved JSON/log                                              |
| Captured default reproduction, diagnostic reporters only | 0    | 242 / 0         | 0                           | `default-before.*`; 14 files                                             |
| App file alone                                           | 0    | 35 / 0          | 0                           | `app-alone.*`                                                            |
| Frontend group                                           | 0    | 65 / 0          | 0                           | `frontend-group.*`; 7 files                                              |
| Finding-removal refresh case alone                       | 0    | 1 / 0           | 0                           | `finding-refresh-targeted.*`                                             |
| Extended-context refresh case alone                      | 0    | 1 / 0           | 0                           | `extended-context-targeted.*`                                            |
| Exact `npm test`, repetition 1                           | 0    | 242 / 0         | 0                           | `default-exact-1.*`; 14 files                                            |
| Exact `npm test`, repetition 2                           | 0    | 242 / 0         | 0                           | `default-exact-2.*`; 14 files                                            |
| Exact `npm test -- --maxWorkers=2`                       | 0    | 242 / 0         | 0                           | `two-worker-exact.*`; 14 files                                           |
| Exact `npm run check`                                    | 0    | 242 / 0         | 0                           | `check-default.*`; default workers, ESLint, format, TypeScript and build |
| Exact `npm run build`                                    | 0    | Not applicable  | Not applicable              | `build-final.*`; TypeScript and Vite, 257 modules                        |

The two single-case diagnostics intentionally select one existing case; the other 34 cases are excluded by that diagnostic filter. **No test was changed to skip or disabled in the full runs**, which each executed all 242 tests. An initial anchored name filter matched zero tests (`finding-refresh-alone.*`: 35 excluded); it is retained for transparency and is **not counted as verification**. The corrected filter then executed and passed the intended case.

Inspection findings:

- **Mocks:** App and hook tests use `clearAllMocks`; this clears call history but preserves implementations and queued once-responses. Both [Vitest's documentation](https://main.vitest.dev/api/vi#vi-clearallmocks) and the installed spy implementation confirm that distinction. A failed case could leave a response for a later case, making this a possible secondary-failure mechanism. No queue leak was captured in these reproductions, so no reset or mock rewrite was justified as a fix.
- **Timers and asynchronous cleanup:** no test-owned `setTimeout`/`setInterval`, fake-timer configuration or timer overrides were found. UI suites explicitly register `afterEach(cleanup)`; the installed React Testing Library cleanup unmounts roots and clears its containers. Deferred-request cases use `act`/`waitFor` and generation guards. Reproductions reported no teardown timeout, unhandled rejection or late-update exception. This does not prove every possible asynchronous schedule safe.
- **Shared state/files/environment:** no test file writes, environment mutations, concurrent declarations or manifest reads were found. Fork/file isolation remains enabled. No cross-file shared-state failure was demonstrated. The manifest is not a test input in the inspected configuration/tests, and all reproductions passed with the same approved manifest.
- **Workers/resources:** no child run ended by signal, no worker crash/OOM message appeared, and no assertion or timeout failure occurred in captured reproductions. The historical TypeError is an application render exception, not itself evidence of a worker crash. The complete original assertion/timeout classification remains unavailable.

## Changes, validation and remaining uncertainty

**No application source, tests, dependencies, runner configuration, assertions, timeouts, concurrency, or unhandled-error behavior were changed. No permanent worker cap is proposed from this evidence.** SHA-256 comparisons confirm the manifest, package file, dependency lockfile and Vitest configuration match their investigation-start values.

Documentation changes only: this report, the latest receipt in `IMPLEMENTATION_STATUS.md`, and the investigation outcome in `docs/PHASE2_ACCESS_PROPOSAL.md`. Local generated builds and Git-ignored diagnostic artifacts are not deployments or dependency changes.

After documenting the outcomes, **`npm run format:check` and `git diff --check` both passed, exit 0**. The formatting log and command metadata are preserved as `formatting-final.*` in the local evidence directory.

The default check **currently passes without a workaround**, including repeated default test runs. The original failure remains unresolved rather than fixed: resource contention and mock-queue carryover are hypotheses, not established diagnoses. Repeated passes are bounded evidence, not a guarantee against future flakes. If the failure recurs, retain its full log and error inventory before rerunning; those are needed to distinguish a primary timeout/assertion from a subsequent bad mock response.

The existing Forge lint result remains **0 errors, 0 warnings, 1 unapproved `MAJOR_VERSION_RULE` item**. Forge lint was not rerun, approved or bypassed during this investigation. No cloud action is proposed by this report. Existing longer-cursor-cycle/changing-page, missing-evidence, permission/error and other live-verification gaps remain open; no live acceptance was added.

## Follow-up 2026-11-12: cascade amplifier

This follow-up was local only. It made no source, configuration, dependency, worker-count or default-timeout change, and no deployment, browser action or live request. Timeouts were lowered only through per-run `--testTimeout` flags.

### The two episodes

- **Episode A** is the original incident above: exit 1, 203 passed / 39 failed, 5 failed files, 16 unhandled errors. Only excerpts survive. **Its first failure was never captured**, so it is not known whether it began with a timeout.
- **Episode B** is a later `npm run check` on 2026-11-07 at 17:15, with a full log in `.cache/confluence-local-verification-2026-11-07/contextguard-confluence-acceptance-check.log`. That folder's `failed-run-inventory.json` records Episode B, not Episode A. Results:
  - 288 passed / 37 failed in 3 files, 15 unhandled errors.
  - Four tests timed out at the 5,000 ms limit: the second `App.test.tsx` test at 6,131 ms, both `AppConfluence.test.tsx` tests at 5,458 and 6,068 ms, and one `ConfluencePageDetails.test.tsx` test at 5,703 ms.
  - After the App timeout, 33 more App tests failed. All 15 unhandled errors were the `App.tsx:27` `releases.find` TypeError, attributed to `App.test.tsx`.
  - The two other files, which already reset `invoke` with `mockReset()`, had timeouts but no further failures.

### The amplifier: a queued-mock leak

- **The leak.** `App.test.tsx` reset mocks with `vi.clearAllMocks()` only. In the installed `@vitest/spy` 5.1.0, `mockClear` clears call history but keeps queued `mockResolvedValueOnce` responses and persistent implementations.
- **How it cascades.** When a test times out partway through, its unconsumed responses are served to later tests:
  1. `listReleases` receives an issue page, so `page.releases` is `undefined`.
  2. `ProjectPage` throws at `App.tsx:27` and React unmounts the page.
  3. Later tests see an empty body, or another test's release options.
- **Scope of the explanation.**
  - Episode B's cascade matches this mechanism directly.
  - Episode A's surviving excerpts show the same `App.tsx:27` TypeError in `App.test.tsx`. That is consistent with the same amplifier, but it is a symptom match only.
- **Fix:** commit `5a98545` adds `vi.mocked(invoke).mockReset()` to the existing `beforeEach`, keeping `vi.clearAllMocks()`. This matches the other two UI test files.

### Experiment 1 results

| Run                                                   | Exit | Result                                                                                                                                                                                                  |
| ----------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App file, default timeout, before fix                 | 0    | 35/35 passed. Tests 1–2 took 296 and 253 ms; all others ≤ 134 ms. `--testTimeout=200` chosen from this gap.                                                                                             |
| App file, `--testTimeout=200`, before fix             | 1    | 35/35 failed; 20 unhandled errors (17 `App.tsx:27` TypeErrors, 2 `network failure`, 1 `reading 'status'`); 5 wrong-release-option failures (tests 6, 12, 16, 20, 35); tests that took 5–7 ms timed out. |
| Control: `ConfluencePageDetails`, `--testTimeout=200` | 0    | 7/7 passed, slowest 132 ms. No timeout fired, so this control was inconclusive.                                                                                                                         |
| App file, default timeout, after fix                  | 0    | 35/35 passed.                                                                                                                                                                                           |
| App file, `--testTimeout=200`, after fix              | 1    | 2 failed, 33 passed: only the forced timeouts of tests 1–2 (230 and 215 ms). Zero `App.tsx:27` TypeErrors, zero wrong-option failures, zero unhandled errors.                                           |
| Control: `ConfluencePageDetails`, `--testTimeout=100` | 1    | Tests 1–4 timed out (121, 148, 104 and 136 ms); tests 5–7 passed. No failure other than a timeout and no unhandled errors.                                                                              |

In the 200 ms control run, tests 2–4 of `ConfluencePageDetails` took 56, 43 and 27 ms. In the 100 ms run they exceeded 100 ms. **This variation is unexplained.** It may be timing variation between runs, or slowdown from a timed-out test's leftover async work. No wrong-state failure accompanied it.

After the fix, `npm test` passed 343/343 tests in 21 files with no unhandled errors, and typecheck, lint, `format:check` and `git diff --check` exited 0.

The run artifacts were written to a temporary session scratchpad and are not preserved in this repository.

### What remains unexplained

- **The trigger.** What made the first test exceed 5,000 ms in Episode B is unexplained. That test normally takes 0.25–1.7 s. Three separate test-file processes timed out in the same run, which suggests a cause outside the test files, such as CPU contention, but no load samples exist for Episode B.
- **Episode A's start.** Its first failure, its other failed files and its error inventory were never captured.
- **Experiment 2 was not run.** That experiment would repeat the full suite under synthetic CPU load. Contention therefore remains a hypothesis.

A future timeout should now fail only the test that times out instead of most of `App.test.tsx`. Nothing here fixes the trigger.

## Follow-up 2026-12-05: parallel worker contention and `maxWorkers: 2`

### Root-cause analysis

With `39` test files (`634` tests) on an 8-CPU macOS host, Vitest `5.1.0` defaulted to `pool: 'forks'`, `isolate: true`, and `maxWorkers: 7` (`availableParallelism() - 1`). Running `7` isolated Node child processes concurrently saturated CPU/I/O during `jsdom`, Vite transform, and React/Testing Library startup (`~2.4s–4.3s` startup per worker, `~44s–45s` total), triggering intermittent `5,000 ms` test timeouts (`App.test.tsx`, `ConfluencePageDetails.test.tsx`, `JiraEvidenceDetails.test.tsx`, `ContextMap.test.tsx`, `snapshot.test.ts`, `snapshotPairCompare.test.ts`, `snapshotRetentionScale.test.ts`) and `1,000 ms` `waitFor` event-loop starvation timeouts in `useReleaseContext.test.tsx`.

Additionally, `tests/frontend/useReleaseContext.test.tsx` still used `vi.clearAllMocks()` without `vi.mocked(invoke).mockReset()`, leaving a potential queued-mock cascade amplifier if an earlier test timed out mid-sequence.

### Changes made

- **[vitest.config.ts](../vitest.config.ts):** Added `maxWorkers: 2` while preserving `environment: 'node'`, `isolate: true`, the default `forks` pool, and the strict `5,000 ms` default test timeout.
- **[tests/frontend/useReleaseContext.test.tsx](../tests/frontend/useReleaseContext.test.tsx):** Added `vi.mocked(invoke).mockReset()` in `beforeEach` alongside `vi.clearAllMocks()`.
- No production code, `manifest.yml`, scopes, or test assertions were changed, and no tests were skipped or retried.

### Validation evidence (2026-12-05)

| Run                                             | Command         | Result                                                                                | Duration                                        |
| ----------------------------------------------- | --------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Baseline before fix (default 7 workers, 3 runs) | `npm run check` | Failed intermittently (`2`–`12` tests timed out at `5,000 ms` / `waitFor` `1,000 ms`) | `43.8s`–`45.4s` (`~2.4s`–`4.3s` worker startup) |
| Post-fix repetition 1                           | `npm run test`  | `39` files, `634/634` passed                                                          | `17.39s`                                        |
| Post-fix repetition 2                           | `npm run test`  | `39` files, `634/634` passed                                                          | `15.64s`                                        |
| Post-fix repetition 3                           | `npm run test`  | `39` files, `634/634` passed                                                          | `15.62s` (`~389ms` worker startup)              |

### Remaining known limitations

- Capping `maxWorkers: 2` eliminates local parallel worker startup thrashing under current suite size (`39` files) without relaxing `isolate: true` or the `5,000 ms` test timeout; extreme external host CPU saturation could still slow individual runs, and future growth in jsdom test files should continue to be monitored.

## Follow-up 2026-12-08: external host load and a jsdom-only timeout

### Evidence

During the 5.6.0–5.8.0 increments, every intermittent failure was `Error: Test timed out in 5000ms.`, each coincided with heavy load from other processes on the host, and each test passed on an unchanged re-run once load dropped:

| Run                                   | 1-min load avg | Timed-out tests                                                                    | Environment |
| ------------------------------------- | -------------- | ---------------------------------------------------------------------------------- | ----------- |
| 5.6.0 pre-deploy `npm run check`      | ~740           | 4 UI tests                                                                         | jsdom       |
| Timing-fix `npm run check` (1st)      | ~295           | `App`, `ContextMap`, `DecisionDriftPanel`, `ReleaseSnapshots`, `RiskCard` (1 each) | jsdom       |
| Timing-fix `npm run check` (2nd)      | rising to ~200 | `AppConfluence`                                                                    | jsdom       |
| Suppression disclosure `npm run test` | ~20–70         | `AppDependencies`                                                                  | jsdom       |
| Suppression disclosure `npm run test` | ~90            | `App`, `ContextMap`                                                                | jsdom       |
| Navigation polish `npm run test`      | rising to ~77  | `snapshotRetentionScale` (100-issue comparison)                                    | node        |

No failure was an assertion failure, and none reproduced at low load. With `maxWorkers: 2` already in place (2026-12-05), the remaining cause is CPU starvation from outside the suite, which no worker cap can control. jsdom tests are the most exposed: each renders React, flushes effects and drives `user-event` through a simulated DOM, and 13 of the 14 timeouts above were jsdom tests.

### Change

- **[vitest.config.ts](../vitest.config.ts):** two Vitest projects. `jsdom` contains exactly the test files whose own docblock declares `// @vitest-environment jsdom` (classified by reading each file, so the setting follows the environment rather than a directory); it gets `testTimeout` and `hookTimeout` of `15,000 ms`. `node` contains every other test file and keeps Vitest's `5,000 ms` default, so slow rule, resolver, storage and collector paths still fail fast. `include` is set per project only, because `extends: true` would otherwise append the root `include` to the jsdom file list. `maxWorkers: 2`, `isolate`, the forks pool and the default `node` environment are unchanged.
- **No retries.** `retry` was deliberately not enabled. A retry would let an intermittent real defect pass silently, and a retried test can inherit pending timers or queued mocks from a timed-out attempt, the same cascade mechanism documented on 2026-11-12. A deterministic failure behaves exactly as before.
- No test, assertion, product code, `manifest.yml`, scope or snapshot format changed.

### Validation

- `vitest list` partition: `jsdom` 19 files (all `tests/frontend/*.test.tsx`), `node` 32 files (including `tests/frontend/api.test.ts`), no file in both, 51 in total.
- Temporary probes, deleted after the run: a jsdom test awaiting 6 s **passed**; the same wait in a node test **failed** with `Test timed out in 5000ms`; a jsdom `expect(1).toBe(2)` **failed once** (28 ms), with no retry.

### Remaining limitations

- Node tests keep the 5 s budget, so a heavily loaded host can still time out a large node test such as `snapshotRetentionScale`. That case was seen once and left alone deliberately; widening the node budget would weaken the fast-fail signal for the whole backend.
- Testing Library's `waitFor` / `findBy*` default of `1,000 ms` is unchanged. None of the failures above were `waitFor` timeouts, but extreme load could still produce one.
- 15 s bounds how long a genuinely hung UI test takes to fail; it is not a guarantee against starvation beyond that.
