import { useEffect, useRef, useState } from 'react';
import { call, errorMessage } from '../api';
import { evaluateOpenBlockers } from '../../shared/risk/openBlockers';
import { asReleaseIssue, labelsText, resolutionText } from '../../shared/snapshot/compareSnapshot';
import type { ReleaseSelection } from '../../shared/types/release';
import {
  SNAPSHOT_LIMITS,
  type SnapshotCompareResult,
  type SnapshotDeleteResult,
  type SnapshotListResult,
  type SnapshotPairCompareResult,
  type SnapshotSaveResult,
  type SnapshotSummary,
  type SnapshotView,
  type SnapshotViewResult,
} from '../../shared/types/snapshot';
import {
  ComparisonDetails,
  PairComparisonDetails,
  compareMessage,
  pairCompareMessage,
} from './SnapshotComparison';
import { snapshotAge, storageMessage, time } from './snapshotFormat';

export { snapshotAge } from './snapshotFormat';

function saveMessage(result: SnapshotSaveResult): string {
  switch (result.state) {
    case 'saved':
      return 'Snapshot saved. The saved list can take a moment to update.';
    case 'refused':
      return result.reason === 'limit-reached'
        ? `Snapshot not saved: this release already has ${SNAPSHOT_LIMITS.perRelease} saved snapshots. Delete an older snapshot first.`
        : 'Snapshot not saved: this release is too large to store.';
    default:
      return storageMessage(result.state, 'Snapshot not saved', 'written');
  }
}

type ListState =
  | { status: 'idle' | 'loading' }
  | { status: 'loaded'; result: SnapshotListResult }
  | { status: 'failed'; message: string };
type ViewState =
  | { status: 'loading'; snapshotId: string }
  | { status: 'loaded'; result: SnapshotViewResult }
  | { status: 'failed'; message: string };
type CompareState =
  | { status: 'loading'; kind: 'current' | 'pair' }
  | { status: 'loaded'; result: SnapshotCompareResult }
  | { status: 'pair-loaded'; result: SnapshotPairCompareResult }
  | { status: 'failed'; message: string };

function SnapshotDetails({ snapshot, nowMs }: { snapshot: SnapshotView; nowMs: number }) {
  const report = evaluateOpenBlockers(snapshot.issues.map(asReleaseIssue));
  return (
    <section aria-label="Saved snapshot details">
      <p className="snapshot-banner" role="note">
        <strong>Saved snapshot</strong> — {time(snapshot.savedAt)} (
        {snapshotAge(snapshot.savedAt, nowMs)}). This is not current Jira data.
      </p>
      <p className="muted">
        {snapshot.issues.length} saved issues shown · expires {time(snapshot.expiresAt)}
      </p>
      {snapshot.coverage.hasMore && (
        <p className="scope-note">
          This snapshot holds {snapshot.coverage.issuesSaved} issues; Jira reported more issues in
          this release when it was saved.
        </p>
      )}
      {snapshot.hiddenCount > 0 && (
        <p className="scope-note">
          {snapshot.hiddenCount} saved {snapshot.hiddenCount === 1 ? 'issue is' : 'issues are'} not
          shown because {snapshot.hiddenCount === 1 ? 'it is' : 'they are'} no longer visible to
          you.
        </p>
      )}
      <h3>Blocker check as of this snapshot</h3>
      <p className="muted">
        {report.evaluatedCount} evaluated · {report.notEvaluatedCount} not evaluated, from the saved
        issues you can still see. This is not a current result.
      </p>
      {report.findings.length > 0 ? (
        <ul className="finding-list">
          {report.findings.map((finding) => (
            <li key={finding.id}>{finding.title} (as of the snapshot)</li>
          ))}
        </ul>
      ) : (
        <p>No matching blockers in the saved issues shown.</p>
      )}
      {snapshot.linkedBlockers && (
        <>
          <h4>Linked blockers as of this snapshot</h4>
          {snapshot.linkedBlockers.linkEvidence === 'unavailable' ? (
            <p className="muted">
              Linked-blocker evidence was unavailable when this snapshot was saved.
            </p>
          ) : (
            <>
              {snapshot.linkedBlockers.linkEvidence === 'partial' && (
                <p className="scope-note">
                  Issue link evidence was partial when this snapshot was saved.
                </p>
              )}
              {snapshot.linkedBlockers.findings.length > 0 ? (
                <ul className="finding-list">
                  {snapshot.linkedBlockers.findings.map((finding) => (
                    <li key={finding.id}>
                      {finding.blockerIssueKey} blocks {finding.issueKey} ({finding.blockerStatus},
                      as of the snapshot)
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No matching linked blockers in the saved issues shown.</p>
              )}
              {snapshot.linkedBlockers.notEvaluated.length > 0 && (
                <details className="unevaluated-issues">
                  <summary>
                    Not-evaluated linked blockers as of this snapshot:{' '}
                    {snapshot.linkedBlockers.notEvaluated.length}
                  </summary>
                  <ul>
                    {snapshot.linkedBlockers.notEvaluated.map((item, index) => (
                      <li key={`${item.scope}:${index}`}>
                        {item.scope}: {item.reason}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </>
      )}
      {snapshot.issues.length > 0 && (
        <div className="table-scroll">
          <table>
            <caption className="sr-only">Saved issues in this snapshot</caption>
            <thead>
              <tr>
                <th>Key</th>
                <th>Summary</th>
                <th>Status</th>
                <th>Type</th>
                <th>Labels</th>
                <th>Resolution</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.issues.map((issue) => (
                <tr key={issue.id}>
                  <td>{issue.key}</td>
                  <td>{issue.summary}</td>
                  <td>{issue.status}</td>
                  <td>{issue.type}</td>
                  <td>{labelsText(issue)}</td>
                  <td>{resolutionText(issue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function viewMessage(result: Exclude<SnapshotViewResult, { state: 'available' }>): string {
  switch (result.state) {
    case 'not-found':
      return 'This snapshot no longer exists or has expired.';
    case 'unreadable':
      return "This snapshot can't be displayed (unsupported or damaged format).";
    default:
      return storageMessage(result.state, 'Snapshots are unavailable', 'read');
  }
}

/** Saved snapshots are kept apart from live data and are only loaded on an explicit click. */
export function ReleaseSnapshots({
  release,
  now = () => Date.now(),
}: {
  release: ReleaseSelection;
  now?: () => number;
}) {
  const active = useRef(true);
  useEffect(
    () => () => {
      active.current = false;
    },
    [],
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [list, setList] = useState<ListState>({ status: 'idle' });
  const [view, setView] = useState<ViewState>();
  const [confirming, setConfirming] = useState<string>();
  const [comparison, setComparison] = useState<CompareState>();
  const [pairTarget, setPairTarget] = useState('');
  // Each request gets a number; a response for an earlier snapshot or request is dropped.
  const compareRequest = useRef(0);
  const resetComparison = () => {
    compareRequest.current++;
    setComparison(undefined);
    setPairTarget('');
  };
  const selection = { kind: release.kind, id: release.id };

  async function loadList() {
    setList({ status: 'loading' });
    try {
      const result = await call<SnapshotListResult>('listSnapshots', { release: selection });
      if (active.current) setList({ status: 'loaded', result });
    } catch (error) {
      if (active.current)
        setList({
          status: 'failed',
          message: `Saved snapshots could not be loaded: ${errorMessage(error)}`,
        });
    }
  }

  async function save() {
    setSaving(true);
    setNotice('');
    try {
      const result = await call<SnapshotSaveResult>('saveSnapshot', { release: selection });
      if (!active.current) return;
      setNotice(saveMessage(result));
      if (result.state === 'saved')
        setList((current) =>
          current.status === 'loaded' && current.result.state === 'available'
            ? {
                status: 'loaded',
                result: {
                  ...current.result,
                  snapshots: [result.snapshot, ...current.result.snapshots],
                },
              }
            : current,
        );
    } catch (error) {
      if (active.current) setNotice(`Snapshot not saved: ${errorMessage(error)}`);
    } finally {
      if (active.current) setSaving(false);
    }
  }

  async function compareWithCurrent(snapshotId: string) {
    const request = ++compareRequest.current;
    setPairTarget('');
    setComparison({ status: 'loading', kind: 'current' });
    try {
      const result = await call<SnapshotCompareResult>('compareSnapshot', {
        release: selection,
        snapshotId,
      });
      if (active.current && request === compareRequest.current)
        setComparison({ status: 'loaded', result });
    } catch (error) {
      if (active.current && request === compareRequest.current)
        setComparison({
          status: 'failed',
          message: `Comparison unavailable: current Jira data could not be loaded. ${errorMessage(error)}`,
        });
    }
  }

  /** Compares two saved snapshots; the backend orders them by save time. */
  async function compareWithSnapshot(snapshotId: string, otherSnapshotId: string) {
    const request = ++compareRequest.current;
    setPairTarget(otherSnapshotId);
    setComparison({ status: 'loading', kind: 'pair' });
    try {
      const result = await call<SnapshotPairCompareResult>('compareSnapshots', {
        release: selection,
        snapshotId,
        otherSnapshotId,
      });
      if (active.current && request === compareRequest.current)
        setComparison({ status: 'pair-loaded', result });
    } catch (error) {
      if (active.current && request === compareRequest.current)
        setComparison({
          status: 'failed',
          message: `Comparison unavailable: ${errorMessage(error)}`,
        });
    }
  }

  async function open(snapshotId: string) {
    resetComparison();
    setView({ status: 'loading', snapshotId });
    try {
      const result = await call<SnapshotViewResult>('getSnapshot', {
        release: selection,
        snapshotId,
      });
      if (active.current) setView({ status: 'loaded', result });
    } catch (error) {
      if (active.current)
        setView({
          status: 'failed',
          message: `Saved snapshot could not be shown: ${errorMessage(error)}`,
        });
    }
  }

  async function remove(snapshotId: string) {
    setConfirming(undefined);
    setNotice('');
    try {
      const result = await call<SnapshotDeleteResult>('deleteSnapshot', {
        release: selection,
        snapshotId,
      });
      if (!active.current) return;
      if (result.state !== 'deleted') {
        setNotice(storageMessage(result.state, 'Snapshot not deleted', 'written'));
        return;
      }
      setNotice('Snapshot deleted.');
      setList((current) =>
        current.status === 'loaded' && current.result.state === 'available'
          ? {
              status: 'loaded',
              result: {
                ...current.result,
                snapshots: current.result.snapshots.filter((s) => s.snapshotId !== snapshotId),
                unreadable: current.result.unreadable.filter((id) => id !== snapshotId),
              },
            }
          : current,
      );
      // A comparison renders only inside an open snapshot, and opening any snapshot resets it.
      setView((current) =>
        current?.status === 'loaded' &&
        current.result.state === 'available' &&
        current.result.snapshot.snapshotId === snapshotId
          ? undefined
          : current,
      );
    } catch (error) {
      if (active.current) setNotice(`Snapshot not deleted: ${errorMessage(error)}`);
    }
  }

  const deleteControls = (snapshotId: string) =>
    confirming === snapshotId ? (
      <>
        {' '}
        Delete this snapshot for everyone?{' '}
        <button onClick={() => void remove(snapshotId)}>Confirm delete</button>{' '}
        <button className="subtle" onClick={() => setConfirming(undefined)}>
          Cancel
        </button>
      </>
    ) : (
      <>
        {' '}
        <button className="subtle" onClick={() => setConfirming(snapshotId)}>
          Delete
        </button>
      </>
    );

  const row = (summary: SnapshotSummary) => (
    <li key={summary.snapshotId}>
      Saved {time(summary.savedAt)} ({snapshotAge(summary.savedAt, now())}) · {summary.issueCount}{' '}
      issues{summary.hasMore ? ' (partial)' : ''} · expires {time(summary.expiresAt)}
      {summary.storageExpiry === 'missing' && ' (storage expiry not reported)'}
      {summary.storageExpiry === 'mismatch' && ' (storage expiry differs)'}{' '}
      <button className="link" onClick={() => void open(summary.snapshotId)}>
        View
      </button>
      {deleteControls(summary.snapshotId)}
    </li>
  );

  const nowMs = now();
  const openSnapshotId =
    view?.status === 'loaded' && view.result.state === 'available'
      ? view.result.snapshot.snapshotId
      : undefined;
  // Other loaded snapshots of this release; the open one is never offered.
  const otherSnapshots =
    list.status === 'loaded' && list.result.state === 'available'
      ? list.result.snapshots.filter((summary) => summary.snapshotId !== openSnapshotId)
      : [];
  const comparing = comparison?.status === 'loading';
  return (
    <section className="panel" aria-label="Saved snapshots">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Saved snapshots</p>
          <h2>Release snapshots</h2>
        </div>
        <button disabled={saving} onClick={() => void save()}>
          {saving ? 'Saving snapshot…' : 'Save snapshot'}
        </button>
      </div>
      <p className="muted">
        A snapshot is a saved copy of this release&apos;s Jira issue list (up to{' '}
        {SNAPSHOT_LIMITS.maxIssues} issues). It is never current Jira data.
      </p>
      <ul className="scope-note" aria-label="Snapshot limitations">
        <li>
          Saved summaries and fields are not re-checked; edits made in Jira after saving are not
          shown.
        </li>
        <li>Any user with access to this project can delete any snapshot.</li>
        <li>Who saved a snapshot is not recorded. Assignees and other people are not saved.</li>
        <li>
          Snapshots expire after {SNAPSHOT_LIMITS.ttlDays} days. What happens to saved snapshots
          after the app is uninstalled is unverified.
        </li>
      </ul>
      {notice && <p role="status">{notice}</p>}
      {list.status === 'idle' && (
        <button onClick={() => void loadList()}>Show saved snapshots</button>
      )}
      {list.status === 'loading' && <p role="status">Loading saved snapshots…</p>}
      {list.status === 'failed' && (
        <p className="error-state" role="alert">
          {list.message} <button onClick={() => void loadList()}>Try again</button>
        </p>
      )}
      {list.status === 'loaded' &&
        (list.result.state !== 'available' ? (
          <p className="error-state" role="alert">
            {storageMessage(list.result.state, 'Snapshots are unavailable', 'read')}{' '}
            <button onClick={() => void loadList()}>Try again</button>
          </p>
        ) : (
          <>
            {list.result.snapshots.length === 0 && list.result.unreadable.length === 0 && (
              <p>No saved snapshots for this release.</p>
            )}
            <ul aria-label="Saved snapshot list">
              {list.result.snapshots.map(row)}
              {list.result.unreadable.map((snapshotId) => (
                <li key={snapshotId}>
                  This snapshot can&apos;t be displayed (unsupported or damaged format).
                  {deleteControls(snapshotId)}
                </li>
              ))}
            </ul>
            {list.result.expiredCount > 0 && (
              <p className="muted">
                {list.result.expiredCount} expired{' '}
                {list.result.expiredCount === 1 ? 'snapshot is' : 'snapshots are'} no longer shown.
              </p>
            )}
            {list.result.moreStored && (
              <p className="muted">More snapshots are stored than can be listed here.</p>
            )}
            <button className="subtle" onClick={() => void loadList()}>
              Refresh saved snapshots
            </button>
          </>
        ))}
      {view?.status === 'loading' && <p role="status">Loading saved snapshot…</p>}
      {view?.status === 'failed' && (
        <p className="error-state" role="alert">
          {view.message}
        </p>
      )}
      {view?.status === 'loaded' &&
        (view.result.state === 'available' ? (
          <>
            <SnapshotDetails snapshot={view.result.snapshot} nowMs={nowMs} />
            <button disabled={comparing} onClick={() => void compareWithCurrent(openSnapshotId!)}>
              {comparing ? 'Comparing…' : 'Compare with current'}
            </button>{' '}
            <button
              className="subtle"
              onClick={() => {
                resetComparison();
                setView(undefined);
              }}
            >
              Close snapshot
            </button>
            {otherSnapshots.length > 0 ? (
              <p>
                <label>
                  Compare with another snapshot{' '}
                  <select
                    disabled={comparing}
                    value={pairTarget}
                    onChange={(event) => {
                      if (event.target.value)
                        void compareWithSnapshot(openSnapshotId!, event.target.value);
                    }}
                  >
                    <option value="">Choose a saved snapshot</option>
                    {otherSnapshots.map((summary) => (
                      <option key={summary.snapshotId} value={summary.snapshotId}>
                        Saved {new Date(summary.savedAt).toLocaleString()} (
                        {snapshotAge(summary.savedAt, nowMs)})
                      </option>
                    ))}
                  </select>
                </label>
              </p>
            ) : (
              <p className="muted">Save another snapshot to compare.</p>
            )}
            {comparison?.status === 'loading' && (
              <p role="status">
                {comparison.kind === 'current'
                  ? 'Collecting current Jira data to compare…'
                  : 'Comparing the two snapshots…'}
              </p>
            )}
            {comparison?.status === 'failed' && (
              <p className="error-state" role="alert">
                {comparison.message}
              </p>
            )}
            {comparison?.status === 'loaded' &&
              (comparison.result.state === 'available' ? (
                <ComparisonDetails comparison={comparison.result.comparison} nowMs={nowMs} />
              ) : (
                <p className="error-state" role="alert">
                  {compareMessage(comparison.result)}
                </p>
              ))}
            {comparison?.status === 'pair-loaded' &&
              (comparison.result.state === 'available' ? (
                <PairComparisonDetails comparison={comparison.result.comparison} nowMs={nowMs} />
              ) : (
                <p className="error-state" role="alert">
                  {pairCompareMessage(comparison.result)}
                </p>
              ))}
          </>
        ) : (
          <p className="error-state" role="alert">
            {viewMessage(view.result)}
          </p>
        ))}
    </section>
  );
}
