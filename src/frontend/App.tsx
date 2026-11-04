import { useEffect, useRef, useState } from 'react';
import { router } from '@forge/bridge';
import { call, errorMessage } from './api';
import { EmptyState } from './components/EmptyState';
import { ErrorState } from './components/ErrorState';
import { ReleaseSelector } from './components/ReleaseSelector';
import { useReleaseContext } from './hooks/useReleaseContext';
import type { ReleaseOption, ReleaseOptionsPage } from '../shared/types/release';

export default function App() {
  const [revision, setRevision] = useState(0);
  return <ProjectPage key={revision} refreshList={() => setRevision((value) => value + 1)} />;
}

function ProjectPage({ refreshList }: { refreshList: () => void }) {
  const [releases, setReleases] = useState<ReleaseOption[]>([]);
  const [paging, setPaging] = useState<ReleaseOptionsPage>();
  const [selected, setSelected] = useState('');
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
      {release && <ReleaseIssues key={`${release.kind}:${release.id}`} release={release} />}
      {!loading && !release && releases.length > 0 && (
        <EmptyState title="Choose a release to get started">
          Select a fix version or epic above to see its linked Jira work.
        </EmptyState>
      )}
    </main>
  );
}

function ReleaseIssues({ release }: { release: ReleaseOption }) {
  const context = useReleaseContext(release);
  const [linkError, setLinkError] = useState('');
  const visibleData = context.data;
  return (
    <section className="panel" aria-label="Release issues" aria-busy={context.loading}>
      <div className="section-heading">
        <div>
          <p className="eyebrow">{release.kind === 'version' ? 'Fix version' : 'Release epic'}</p>
          <h2>{release.title}</h2>
        </div>
        <button disabled={context.loading} onClick={context.refresh}>
          Refresh issues
        </button>
      </div>
      {context.loading && <p role="status">Loading release issues…</p>}
      {context.error != null && <ErrorState error={context.error} retry={context.refresh} />}
      {visibleData && (
        <>
          <p className="muted">
            {visibleData.release.status}
            {visibleData.release.dueDate ? ` · Target date: ${visibleData.release.dueDate}` : ''}
          </p>
          <p className="muted">
            {visibleData.issues.length} visible issues loaded · Refreshed{' '}
            {new Date(visibleData.collectedAt).toLocaleString()}
          </p>
          <p className="scope-note">
            Only work you can access in this project is shown. This issue list does not assess
            release readiness.
          </p>
          {visibleData.issues.length === 0 ? (
            <EmptyState title="No visible issues in this release">
              Check that work is assigned to this fix version or epic and that you have permission
              to view it.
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
                        <button
                          className="link"
                          onClick={() => {
                            setLinkError('');
                            void router
                              .open(issue.url)
                              .catch(() =>
                                setLinkError(
                                  `Could not open ${issue.key}. Open it from Jira's issue search.`,
                                ),
                              );
                          }}
                        >
                          {issue.key}
                        </button>
                        <span className="issue-type">{issue.type}</span>
                      </td>
                      <td>{issue.summary}</td>
                      <td>
                        <span className="status" data-category={issue.statusCategory}>
                          {issue.status}
                        </span>
                      </td>
                      <td>{issue.assignee ?? 'Unassigned'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {linkError && <p role="alert">{errorMessage(new Error(linkError))}</p>}
          {visibleData.nextPageToken && (
            <button disabled={context.loadingMore} onClick={() => void context.loadMore()}>
              {context.loadingMore ? 'Loading more issues…' : 'Load more issues'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
