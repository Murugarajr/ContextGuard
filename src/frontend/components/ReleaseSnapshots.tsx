import { useEffect, useRef, useState } from 'react';
import { call, errorMessage } from '../api';
import { evaluateOpenBlockers } from '../../shared/risk/openBlockers';
import type { ReleaseIssue, ReleaseSelection } from '../../shared/types/release';
import {
  SNAPSHOT_LIMITS,
  type SnapshotDeleteResult,
  type SnapshotIssue,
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

const asReleaseIssue = (issue: SnapshotIssue): ReleaseIssue => ({
  ...issue,
  descriptionReferences: { state: 'unavailable', reason: 'missing' },
  evidence: { source: 'jira', type: 'jira-issue', objectKey: issue.key, url: issue.url },
});

const labelsText = (issue: SnapshotIssue) =>
  issue.labels.state !== 'available'
    ? `Unavailable (${issue.labels.reason})`
    : issue.labels.value.length === 0
      ? 'No labels'
      : issue.labels.value.join(', ');

const resolutionText = (issue: SnapshotIssue) =>
  issue.resolution.state !== 'available'
    ? `Unavailable (${issue.resolution.reason})`
    : (issue.resolution.value?.name ?? 'Unresolved');

type ListState =
  | { status: 'idle' | 'loading' }
  | { status: 'loaded'; result: SnapshotListResult }
  | { status: 'failed'; message: string };
type ViewState =
  | { status: 'loading'; snapshotId: string }
  | { status: 'loaded'; result: SnapshotViewResult }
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

  async function open(snapshotId: string) {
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
            <button className="subtle" onClick={() => setView(undefined)}>
              Close snapshot
            </button>
          </>
        ) : (
          <p className="error-state" role="alert">
            {viewMessage(view.result)}
          </p>
        ))}
    </section>
  );
}
