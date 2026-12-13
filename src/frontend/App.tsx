import { useEffect, useRef, useState } from 'react';
import { router, view } from '@forge/bridge';
import { call, errorMessage } from './api';
import { DemoData, DemoItems } from './components/DemoData';
import { EmptyState } from './components/EmptyState';
import { ErrorState } from './components/ErrorState';
import { IssueContextDetails } from './components/IssueContextDetails';
import { BlockerFindings } from './components/BlockerFindings';
import { ConfidenceHeader } from './components/ConfidenceHeader';
import { RiskCards } from './components/RiskCard';
import { SuppressedStaleMatches } from './components/SuppressedStaleMatches';
import { ReleaseSelector } from './components/ReleaseSelector';
import { ReleaseSnapshots } from './components/ReleaseSnapshots';
import { useAiPanelAvailable } from './hooks/useAiPanelAvailable';
import { useFullCheck } from './hooks/useFullCheck';
import { useReleaseContext } from './hooks/useReleaseContext';
import { useReleaseConfluence } from './hooks/useReleaseConfluence';
import { useReleaseDependencies } from './hooks/useReleaseDependencies';
import { ContextMap } from './components/ContextMap';
import { DecisionDriftPanel } from './components/DecisionDriftPanel';
import { SemanticClaimCandidates } from './components/SemanticClaimCandidates';
import { assembleReleaseContext } from '../shared/context/releaseContext';
import { evaluateReleaseRisk } from '../shared/risk/engine';
import { readFromJiraCount } from '../shared/context/dependencySource';
import { DEPENDENCY_READINESS_RULE_ID } from '../shared/risk/dependencyReadiness';
import { MISSING_AC_RULE_ID } from '../shared/risk/missingAcceptanceCriteria';
import { STALE_REQUIREMENT_RULE_ID } from '../shared/risk/staleRequirements';
import { RELEASE_CONFLUENCE_PAGE_CAP } from '../shared/types/confluence';
import { TEAMWORK_GRAPH_DEPENDENCY_CAP } from '../shared/types/dependency';
import type { DemoResult } from '../shared/types/demo';
import type { ReleaseOption, ReleaseOptionsPage } from '../shared/types/release';

export default function App() {
  // Reloading the list starts a fresh page; the demo release and its item list survive that.
  const [page, setPage] = useState<{ revision: number; open: string; demo?: DemoResult }>({
    revision: 0,
    open: '',
  });
  return (
    <ProjectPage
      key={page.revision}
      initial={page.open}
      demo={page.demo}
      refreshList={() => setPage((value) => ({ revision: value.revision + 1, open: '' }))}
      openDemo={(releaseId, demo) =>
        setPage((value) => ({
          revision: value.revision + 1,
          open: releaseId ? `version:${releaseId}` : '',
          demo,
        }))
      }
    />
  );
}

function ProjectPage({
  initial,
  demo,
  refreshList,
  openDemo,
}: {
  initial: string;
  demo: DemoResult | undefined;
  refreshList: () => void;
  openDemo: (releaseId: string | undefined, demo?: DemoResult) => void;
}) {
  const [releases, setReleases] = useState<ReleaseOption[]>([]);
  const [paging, setPaging] = useState<ReleaseOptionsPage>();
  const [selected, setSelected] = useState(initial);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<unknown>();
  const generation = useRef<{ active: boolean }>();
  const release = releases.find((item) => `${item.kind}:${item.id}` === selected);

  useEffect(() => {
    const current = { active: true };
    generation.current = current;
    call<ReleaseOptionsPage>('listReleases')
      .then((page) => {
        if (current.active) {
          setReleases(page.releases);
          setPaging(page);
        }
      })
      .catch((reason: unknown) => {
        if (current.active) setError(reason);
      })
      .finally(() => {
        if (current.active) setLoading(false);
      });
    return () => {
      current.active = false;
    };
  }, []);

  async function loadMoreReleases() {
    if (!paging || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true);
    setError(undefined);
    try {
      const page = await call<ReleaseOptionsPage>('listReleases', {
        versionStartAt: paging.versionStartAt,
        epicNextPageToken: paging.epicNextPageToken,
        versionsDone: paging.versionStartAt === undefined,
        epicsDone: paging.epicNextPageToken === undefined,
      });
      if (!current?.active) return;
      setReleases((previous) => [
        ...new Map(
          [...previous, ...page.releases].map((item) => [`${item.kind}:${item.id}`, item]),
        ).values(),
      ]);
      setPaging(page);
    } catch (reason) {
      if (current?.active) setError(reason);
    } finally {
      if (current?.active) setLoadingMore(false);
    }
  }

  const hasMoreReleases =
    paging && (paging.versionStartAt !== undefined || paging.epicNextPageToken !== undefined);

  return (
    <main>
      <header className="page-header">
        <div className="brand-mark" aria-hidden="true">
          C
        </div>
        <div>
          <p className="eyebrow">Release & decision confidence</p>
          <h1>ContextGuard</h1>
          <p className="muted">Start with the work. Build a clearer release decision.</p>
        </div>
      </header>
      <section className="panel" aria-label="Release selection" aria-busy={loading}>
        {loading ? (
          <p role="status">Loading releases from Jira…</p>
        ) : (
          <>
            {error != null && <ErrorState error={error} retry={refreshList} />}
            {(releases.length > 0 || hasMoreReleases) && (
              <ReleaseSelector
                releases={releases}
                value={selected}
                onChange={(value) => {
                  setSelected(value);
                }}
              />
            )}
            {hasMoreReleases && (
              <button disabled={loadingMore} onClick={() => void loadMoreReleases()}>
                {loadingMore ? 'Loading releases…' : 'Load more releases'}
              </button>
            )}
            {!error && releases.length === 0 && !hasMoreReleases && (
              <EmptyState title="No releases found">
                Add a fix version or an epic in this Jira project, then refresh the list.
              </EmptyState>
            )}
            <button className="subtle" onClick={refreshList}>
              Refresh release list
            </button>
          </>
        )}
      </section>
      {demo && <DemoItems result={demo} retry={refreshList} />}
      {release && <ReleaseIssues key={`${release.kind}:${release.id}`} release={release} />}
      {release && (
        <ReleaseSnapshots key={`snapshots:${release.kind}:${release.id}`} release={release} />
      )}
      {!loading && !release && releases.length > 0 && (
        <EmptyState title="Choose a release to get started">
          Select a fix version or epic above to see its linked Jira work.
        </EmptyState>
      )}
      {!loading && !release && !demo && (
        <DemoData
          openRelease={(releaseId) => openDemo(releaseId)}
          onResult={(result) =>
            openDemo(result.state === 'created' ? result.releaseId : undefined, result)
          }
        />
      )}
    </main>
  );
}

function ReleaseIssues({ release }: { release: ReleaseOption }) {
  const context = useReleaseContext(release);
  const [linkError, setLinkError] = useState('');
  const [siteUrl, setSiteUrl] = useState<string>();
  useEffect(() => {
    let active = true;
    void view
      .getContext()
      .then((value) => {
        if (active) setSiteUrl(value.siteUrl);
      })
      .catch(() => {
        if (active) setSiteUrl(undefined);
      });
    return () => {
      active = false;
    };
  }, []);
  const visibleData = context.data;
  const confluence = useReleaseConfluence(release, visibleData?.coverage.firstCollectedAt ?? '');
  const aiAvailable = useAiPanelAvailable(confluence.result?.state === 'completed');
  const dependencies = useReleaseDependencies(
    release,
    visibleData?.coverage.firstCollectedAt ?? '',
  );
  const fullCheck = useFullCheck(context, confluence, dependencies);
  function refreshIssues() {
    fullCheck.reset();
    context.refresh();
  }
  const releaseContext = visibleData
    ? assembleReleaseContext(visibleData, {
        ...(confluence.source ? { confluence: confluence.source } : {}),
        teamworkGraph: dependencies.source ?? { state: 'unavailable', reason: 'not-requested' },
      })
    : undefined;
  const riskReport = releaseContext ? evaluateReleaseRisk(releaseContext) : undefined;
  // Bitbucket is never collected, so it is always listed below and says nothing about this run.
  const uncollected =
    riskReport?.unavailableSources
      .filter((note) => note.source !== 'bitbucket')
      .map((note) => note.label) ?? [];
  const criteriaFindings =
    riskReport?.findings.filter((finding) => finding.ruleId === MISSING_AC_RULE_ID) ?? [];
  const criteriaSummary = riskReport?.ruleSummaries.find(
    (summary) => summary.ruleId === MISSING_AC_RULE_ID,
  );
  const criteriaUnevaluated =
    riskReport?.notEvaluatedItems.filter((item) => item.ruleId === MISSING_AC_RULE_ID) ?? [];
  const staleFindings =
    riskReport?.findings.filter((finding) => finding.ruleId === STALE_REQUIREMENT_RULE_ID) ?? [];
  const staleSummary = riskReport?.ruleSummaries.find(
    (summary) => summary.ruleId === STALE_REQUIREMENT_RULE_ID,
  );
  const staleSuppressed = riskReport?.suppressedFindings ?? [];
  const staleUnevaluated =
    riskReport?.notEvaluatedItems.filter((item) => item.ruleId === STALE_REQUIREMENT_RULE_ID) ?? [];
  const dependencyFindings =
    riskReport?.findings.filter((finding) => finding.ruleId === DEPENDENCY_READINESS_RULE_ID) ?? [];
  const dependencySummary = riskReport?.ruleSummaries.find(
    (summary) => summary.ruleId === DEPENDENCY_READINESS_RULE_ID,
  );
  const dependencyUnevaluated =
    riskReport?.notEvaluatedItems.filter((item) => item.ruleId === DEPENDENCY_READINESS_RULE_ID) ??
    [];
  const readFromJira = readFromJiraCount(
    dependencies.source && 'data' in dependencies.source
      ? dependencies.source.data.dependencyStates
      : undefined,
  );
  function openIssue(url: string, key: string) {
    setLinkError('');
    void router
      .open(url)
      .catch(() => setLinkError(`Could not open ${key}. Try opening it directly.`));
  }
  return (
    <section className="panel" aria-label="Release issues" aria-busy={context.loading}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">{release.kind === 'version' ? 'Fix version' : 'Release epic'}</p>
          <h2>{release.title}</h2>
        </div>
        <div className="release-actions">
          <button
            className="primary"
            disabled={fullCheck.running || context.loading}
            onClick={fullCheck.start}
          >
            {fullCheck.running ? 'Running full check…' : 'Run full check'}
          </button>
          <button disabled={fullCheck.running || context.loading} onClick={refreshIssues}>
            Refresh issues
          </button>
        </div>
      </div>
      {fullCheck.collecting && (
        <p role="status">Checking linked Confluence pages and cross-release dependencies…</p>
      )}
      {fullCheck.finished && (
        <p role="status">
          {uncollected.length === 0
            ? 'Full check finished.'
            : `Full check finished, but ${uncollected.join(' and ')} could not be fully checked. See Unavailable evidence below.`}
        </p>
      )}
      {visibleData &&
        !fullCheck.running &&
        !confluence.source &&
        !dependencies.source &&
        !fullCheck.finished && (
          <p className="scope-note">
            Only Jira issues are checked so far. Select <strong>Run full check</strong> to add
            linked Confluence pages and cross-release dependencies.
          </p>
        )}
      {context.loading && <p role="status">Loading release issues…</p>}
      {context.error != null && <ErrorState error={context.error} retry={refreshIssues} />}
      {context.error != null && !visibleData && (
        <p>No issue evidence is displayed for this failed collection attempt.</p>
      )}
      {visibleData && (
        <>
          {context.error != null && (
            <p className="scope-note">
              Showing previously collected partial evidence. The latest attempt to load more issues
              failed; collection times reflect successful reads only.
            </p>
          )}
          <p className="muted">
            {visibleData.release.status}
            {visibleData.release.dueDate ? ` · Target date: ${visibleData.release.dueDate}` : ''}
          </p>
          <p className="muted">
            {visibleData.coverage.uniqueIssuesLoaded} visible issues loaded ·{' '}
            {visibleData.coverage.pagesRetrieved}{' '}
            {visibleData.coverage.pagesRetrieved === 1 ? 'page' : 'pages'} retrieved
          </p>
          <p className="muted">
            First page collected{' '}
            <time dateTime={visibleData.coverage.firstCollectedAt}>
              {new Date(visibleData.coverage.firstCollectedAt).toLocaleString()}
            </time>
            {' · '}Latest page collected{' '}
            <time dateTime={visibleData.coverage.lastCollectedAt}>
              {new Date(visibleData.coverage.lastCollectedAt).toLocaleString()}
            </time>
            {' · '}
            {visibleData.coverage.hasMore
              ? 'More visible results remain.'
              : 'Jira reports no more visible results.'}
          </p>
          <p className="scope-note">
            Only work you can access in this project is shown. This issue list does not assess
            release readiness. Collection time records retrieval time; Jira search may lag recent
            edits.
          </p>
          {riskReport && <ConfidenceHeader report={riskReport} />}
          <BlockerFindings context={visibleData} openEvidence={openIssue} />
          {riskReport && criteriaSummary && (
            <section className="risk-findings" aria-label="Acceptance criteria check">
              <h3>Acceptance criteria check</h3>
              <p className="muted">
                Acceptance criteria: {criteriaSummary.evaluatedCount} evaluated ·{' '}
                {criteriaSummary.notEvaluatedCount} not evaluated ({visibleData.issues.length}{' '}
                retrieved visible issues)
              </p>
              {criteriaFindings.length > 0 ? (
                <RiskCards findings={criteriaFindings} openEvidence={openIssue} />
              ) : criteriaSummary.evaluatedCount > 0 ? (
                <p>No missing or short acceptance criteria in evaluated issues.</p>
              ) : (
                <p>
                  {criteriaSummary.notEvaluatedCount > 0
                    ? 'Acceptance criteria check not evaluated'
                    : 'No retrieved issues to evaluate'}
                </p>
              )}
              {criteriaUnevaluated.length > 0 && (
                <details className="unevaluated-issues">
                  <summary>
                    Acceptance criteria not evaluated: {criteriaUnevaluated.length}{' '}
                    {criteriaUnevaluated.length === 1 ? 'issue' : 'issues'} — evidence unavailable
                  </summary>
                  <ul>
                    {criteriaUnevaluated.map((item, index) => (
                      <li key={`${item.scope}:${index}`}>
                        {item.scope}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
          {riskReport && staleSummary && (
            <section className="risk-findings" aria-label="Requirements staleness check">
              <div className="section-heading">
                <div>
                  <h3>Requirements staleness check</h3>
                  <p className="muted">
                    Requirements staleness: {staleSummary.evaluatedCount} evaluated ·{' '}
                    {staleSummary.notEvaluatedCount} not evaluated
                    {staleSuppressed.length > 0 &&
                      ` · ${staleSuppressed.length} suppressed`} (cap: {RELEASE_CONFLUENCE_PAGE_CAP}{' '}
                    referenced pages)
                  </p>
                </div>
                <button
                  disabled={confluence.loading || fullCheck.running}
                  onClick={() => {
                    fullCheck.reset();
                    void confluence.collect();
                  }}
                >
                  {confluence.loading
                    ? 'Collecting Confluence pages…'
                    : confluence.source
                      ? 'Refresh referenced Confluence pages'
                      : 'Collect referenced Confluence pages'}
                </button>
              </div>
              {confluence.loading && <p role="status">Collecting referenced Confluence pages…</p>}
              {confluence.error != null && (
                <ErrorState error={confluence.error} retry={() => void confluence.collect()} />
              )}
              {staleFindings.length > 0 ? (
                <RiskCards findings={staleFindings} openEvidence={openIssue} />
              ) : staleSuppressed.length > 0 ? null : staleSummary.evaluatedCount > 0 ? (
                <p>
                  No stale requirement pages detected within the 90-day or post-completion policy.
                </p>
              ) : !confluence.source ? (
                <p>
                  Referenced Confluence pages have not been collected for this release yet. Collect
                  up to {RELEASE_CONFLUENCE_PAGE_CAP} explicitly referenced same-site pages to check
                  staleness.
                </p>
              ) : (
                <p>No collected Confluence pages could be evaluated for staleness.</p>
              )}
              <SuppressedStaleMatches items={staleSuppressed} openEvidence={openIssue} />
              {staleUnevaluated.length > 0 && (
                <details className="unevaluated-issues">
                  <summary>
                    Requirements staleness not evaluated: {staleUnevaluated.length}{' '}
                    {staleUnevaluated.length === 1 ? 'page' : 'pages'} — not collected or evidence
                    unavailable
                  </summary>
                  <ul>
                    {staleUnevaluated.map((item, index) => (
                      <li key={`${item.scope}:${index}`}>
                        {item.scope}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
          {riskReport && dependencySummary && (
            <section className="risk-findings" aria-label="Dependency readiness check">
              <div className="section-heading">
                <div>
                  <h3>Dependency readiness check</h3>
                  <p className="muted">
                    Dependency readiness: {dependencySummary.evaluatedCount} evaluated ·{' '}
                    {dependencySummary.notEvaluatedCount} not evaluated (cap:{' '}
                    {TEAMWORK_GRAPH_DEPENDENCY_CAP} cross-release dependencies)
                  </p>
                </div>
                <button
                  disabled={dependencies.loading || fullCheck.running}
                  onClick={() => {
                    fullCheck.reset();
                    void dependencies.collect();
                  }}
                >
                  {dependencies.loading
                    ? 'Collecting dependency readiness…'
                    : dependencies.source
                      ? 'Refresh dependency readiness'
                      : 'Collect dependency readiness'}
                </button>
              </div>
              {dependencies.loading && (
                <p role="status">Collecting cross-release dependency readiness…</p>
              )}
              {dependencies.error != null && (
                <ErrorState error={dependencies.error} retry={() => void dependencies.collect()} />
              )}
              {readFromJira > 0 && (
                <p className="scope-note">
                  Teamwork Graph could not answer, so{' '}
                  {readFromJira === 1 ? '1 dependency uses' : `${readFromJira} dependencies use`}{' '}
                  the status from Jira issue links instead.
                </p>
              )}
              {dependencyFindings.length > 0 ? (
                <RiskCards findings={dependencyFindings} openEvidence={openIssue} />
              ) : dependencySummary.evaluatedCount > 0 ? (
                <p>
                  No incomplete cross-release dependencies detected in{' '}
                  {readFromJira > 0 ? 'the dependencies checked' : 'Teamwork Graph'}.
                </p>
              ) : !dependencies.source ? (
                <p>
                  Cross-release dependencies have not been collected for this release yet. Collect
                  up to {TEAMWORK_GRAPH_DEPENDENCY_CAP} cross-release blocked-by dependencies via
                  Teamwork Graph to evaluate readiness.
                </p>
              ) : (
                <p>No cross-release dependencies could be evaluated for readiness.</p>
              )}
              {dependencyUnevaluated.length > 0 && (
                <details className="unevaluated-issues">
                  <summary>
                    Dependency readiness not evaluated: {dependencyUnevaluated.length}{' '}
                    {dependencyUnevaluated.length === 1 ? 'dependency' : 'dependencies'} — not
                    collected or evidence unavailable
                  </summary>
                  <ul>
                    {dependencyUnevaluated.map((item, index) => (
                      <li key={`${item.scope}:${index}`}>
                        {item.scope}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>
          )}
          {riskReport && (
            <DecisionDriftPanel
              report={riskReport}
              context={releaseContext!}
              openEvidence={openIssue}
            />
          )}
          {riskReport && aiAvailable && (
            <SemanticClaimCandidates
              release={release}
              resetKey={visibleData.coverage.firstCollectedAt}
              confluence={confluence.result}
              driftEvaluations={riskReport.driftEvaluations ?? []}
              openLink={openIssue}
            />
          )}
          <ContextMap context={releaseContext!} openLink={openIssue} />
          {visibleData.issues.length === 0 ? (
            <EmptyState
              title={
                visibleData.coverage.hasMore
                  ? 'No visible issues on retrieved pages'
                  : 'No visible issues in this release'
              }
            >
              {visibleData.coverage.hasMore
                ? 'Load more issues to continue reading the visible results.'
                : 'Check that work is assigned to this fix version or epic and that you have permission to view it.'}
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table>
                <caption className="sr-only">Jira issues in {release.title}</caption>
                <thead>
                  <tr>
                    <th scope="col">Issue</th>
                    <th scope="col">Summary</th>
                    <th scope="col">Status</th>
                    <th scope="col">Owner</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleData.issues.map((issue) => (
                    <tr key={issue.id}>
                      <td>
                        <button className="link" onClick={() => openIssue(issue.url, issue.key)}>
                          {issue.key}
                        </button>
                        <span className="issue-type">{issue.type}</span>
                      </td>
                      <td>
                        {issue.summary}
                        <IssueContextDetails
                          issue={issue}
                          openEvidence={() =>
                            openIssue(issue.evidence.url, issue.evidence.objectKey)
                          }
                          openLink={openIssue}
                          siteUrl={siteUrl}
                          release={release}
                        />
                      </td>
                      <td>
                        <span className="status" data-category={issue.statusCategory}>
                          {issue.status}
                        </span>
                      </td>
                      <td>
                        {issue.assignee === null
                          ? 'Unassigned'
                          : (issue.assignee ?? 'Owner unavailable')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {linkError && <p role="alert">{errorMessage(new Error(linkError))}</p>}
          {visibleData.nextPageToken && (
            <button
              disabled={context.loadingMore || fullCheck.running}
              onClick={() => {
                fullCheck.reset();
                void context.loadMore();
              }}
            >
              {context.loadingMore ? 'Loading more issues…' : 'Load more issues'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
