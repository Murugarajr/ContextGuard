import { useEffect, useRef, useState } from 'react';
import { call, errorMessage } from '../api';
import { evaluateOpenBlockers } from '../../shared/risk/openBlockers';
import { asReleaseIssue, labelsText, resolutionText } from '../../shared/snapshot/compareSnapshot';
import type { ReleaseSelection } from '../../shared/types/release';
import {
  SNAPSHOT_LIMITS,
  type ComparedField,
  type SnapshotCompareResult,
  type SnapshotComparison,
  type SnapshotDeleteResult,
  type SnapshotListResult,
  type SnapshotSaveResult,
  type SnapshotStorageFailure,
  type SnapshotSummary,
  type SnapshotView,
  type SnapshotViewResult,
} from '../../shared/types/snapshot';

/** Age is always shown: a snapshot is historical by definition, whatever its age. */
export function snapshotAge(savedAt: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(savedAt)) / 60_000);
  const unit = (value: number, name: string) => `${value} ${name}${value === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return unit(minutes, 'minute');
  if (minutes < 24 * 60) return unit(Math.floor(minutes / 60), 'hour');
  return unit(Math.floor(minutes / (24 * 60)), 'day');
}

const time = (value: string) => <time dateTime={value}>{new Date(value).toLocaleString()}</time>;

const storageMessage = (state: SnapshotStorageFailure, action: string, verb: 'read' | 'written') =>
  state === 'rate-limited'
    ? `${action}: the storage rate limit was reached. Try again later.`
    : `${action}: storage could not be ${verb}. Try again later.`;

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
  | { status: 'loading' }
  | { status: 'loaded'; result: SnapshotCompareResult }
  | { status: 'failed'; message: string };

const FIELD_NAMES: Record<ComparedField, string> = {
  key: 'Key',
  summary: 'Summary',
  status: 'Status',
  statusCategory: 'Status category',
  resolution: 'Resolution',
  labels: 'Labels',
};

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

function keyList(label: string, keys: string[]) {
  return keys.length > 0 ? (
    <li>
      {label}: {keys.join(', ')}
    </li>
  ) : null;
}

/** Both sides are timestamped; the collected side is never called "current" without its time. */
function ComparisonDetails({
  comparison,
  nowMs,
}: {
  comparison: SnapshotComparison;
  nowMs: number;
}) {
  const { current, blockers } = comparison;
  const differences =
    comparison.added.length + comparison.removed.length + comparison.changed.length;
  const complete =
    !current.partial && comparison.hiddenCount === 0 && comparison.notFoundInLoadedCount === 0;
  const blockerChanges =
    blockers.newKeys.length + blockers.clearedKeys.length + blockers.leftReleaseKeys.length;
  return (
    <section aria-label="Snapshot comparison">
      <h3>Comparison</h3>
      <p className="snapshot-banner" role="note">
        Snapshot saved {time(comparison.savedAt)} ({snapshotAge(comparison.savedAt, nowMs)})
        compared with Jira collected {time(current.firstCollectedAt)}
        {current.lastCollectedAt !== current.firstCollectedAt && (
          <> to {time(current.lastCollectedAt)}</>
        )}
        . Jira search may lag recent edits.
      </p>
      {current.partial && (
        <p className="scope-note" role="alert">
          Partial: the current release has more issues than were loaded ({current.pagesRetrieved}{' '}
          pages). Issues no longer in this release are not reported.
          {comparison.notFoundInLoadedCount > 0 &&
            ` ${comparison.notFoundInLoadedCount} saved ${plural(comparison.notFoundInLoadedCount, 'issue was', 'issues were')} not found on the loaded pages.`}
        </p>
      )}
      {comparison.snapshotPartial && (
        <p className="scope-note">
          The snapshot itself was partial, so issues shown as added may already have been in the
          release when it was saved.
        </p>
      )}
      {comparison.hiddenCount > 0 && (
        <p className="scope-note">
          {comparison.hiddenCount} saved {plural(comparison.hiddenCount, 'issue', 'issues')}{' '}
          can&apos;t be compared because {plural(comparison.hiddenCount, 'it is', 'they are')} no
          longer visible to you.
        </p>
      )}
      <p className="muted">
        {comparison.added.length} added · {comparison.removed.length} no longer in this release ·{' '}
        {comparison.changed.length} changed · {comparison.unchangedCount} unchanged
      </p>
      {differences === 0 && complete && (
        <p>No differences between the snapshot and the issues collected now.</p>
      )}
      <h4>Blocker check change</h4>
      {blockerChanges === 0 && blockers.unchangedKeys.length === 0 ? (
        <p>No matching blockers on either side.</p>
      ) : (
        <ul className="finding-list">
          {keyList('New blockers', blockers.newKeys)}
          {keyList('No longer blockers', blockers.clearedKeys)}
          {keyList('Blockers that left the release', blockers.leftReleaseKeys)}
          {keyList('Still blockers', blockers.unchangedKeys)}
        </ul>
      )}
      {comparison.added.length > 0 && (
        <>
          <h4>Added since the snapshot</h4>
          <ul>
            {comparison.added.map((issue) => (
              <li key={issue.id}>
                {issue.key} — {issue.summary} ({issue.status})
              </li>
            ))}
          </ul>
        </>
      )}
      {comparison.removedSuppressed ? (
        <p className="muted">
          No longer in this release: not reported, because not every current issue was loaded.
        </p>
      ) : (
        comparison.removed.length > 0 && (
          <>
            <h4>No longer in this release</h4>
            <ul>
              {comparison.removed.map((issue) => (
                <li key={issue.id}>
                  {issue.key} — {issue.summary} (as saved)
                </li>
              ))}
            </ul>
          </>
        )
      )}
      {comparison.changed.length > 0 && (
        <>
          <h4>Changed</h4>
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Changed issues</caption>
              <thead>
                <tr>
                  <th>Issue</th>
                  <th>Field</th>
                  <th>In snapshot</th>
                  <th>Collected now</th>
                </tr>
              </thead>
              <tbody>
                {comparison.changed.flatMap(({ issue, changes }) =>
                  changes.map((change) => (
                    <tr key={`${issue.id}:${change.field}`}>
                      <td>{issue.key}</td>
                      <td>{FIELD_NAMES[change.field]}</td>
                      <td>{change.before}</td>
                      <td>{change.after}</td>
                    </tr>
                  )),
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

function compareMessage(result: Exclude<SnapshotCompareResult, { state: 'available' }>): string {
  switch (result.state) {
    case 'not-found':
      return 'Comparison unavailable: this snapshot no longer exists or has expired.';
    case 'unreadable':
      return "Comparison unavailable: this snapshot can't be displayed (unsupported or damaged format).";
    default:
      return storageMessage(result.state, 'Comparison unavailable', 'read');
  }
}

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
  // Each request gets a number; a response for an earlier snapshot or request is dropped.
  const compareRequest = useRef(0);
  const resetComparison = () => {
    compareRequest.current++;
    setComparison(undefined);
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
    setComparison({ status: 'loading' });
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
      issues{summary.hasMore ? ' (partial)' : ''} · expires {time(summary.expiresAt)}{' '}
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
            <button
              disabled={comparison?.status === 'loading'}
              onClick={() => void compareWithCurrent(openSnapshotId!)}
            >
              {comparison?.status === 'loading' ? 'Comparing…' : 'Compare with current'}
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
            {comparison?.status === 'loading' && (
              <p role="status">Collecting current Jira data to compare…</p>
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
          </>
        ) : (
          <p className="error-state" role="alert">
            {viewMessage(view.result)}
          </p>
        ))}
    </section>
  );
}
