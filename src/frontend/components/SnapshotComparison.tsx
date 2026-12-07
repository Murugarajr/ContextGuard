import { evaluateSnapshotCommitmentDrift } from '../../shared/drift/snapshotDrift';
import type {
  ComparedField,
  LinkedBlockerEntry,
  SnapshotCompareResult,
  SnapshotComparison,
  SnapshotDiff,
  SnapshotPairCompareResult,
  SnapshotPairComparison,
} from '../../shared/types/snapshot';
import { plural, snapshotAge, storageMessage, time } from './snapshotFormat';

const FIELD_NAMES: Record<ComparedField, string> = {
  key: 'Key',
  summary: 'Summary',
  status: 'Status',
  statusCategory: 'Status category',
  resolution: 'Resolution',
  labels: 'Labels',
};

function keyList(label: string, keys: string[]) {
  return keys.length > 0 ? (
    <li>
      {label}: {keys.join(', ')}
    </li>
  ) : null;
}

function linkedList(label: string, items: LinkedBlockerEntry[]) {
  return items.length > 0 ? (
    <li>
      {label}: {items.map((item) => item.label).join(', ')}
    </li>
  ) : null;
}

type DiffText = {
  noDifferences: string;
  addedHeading: string;
  removedSuffix: string;
  suppressedNote: string;
  beforeColumn: string;
  afterColumn: string;
};

/** The parts both comparison kinds share. "No differences" needs a complete comparison. */
function DiffBody({
  diff,
  complete,
  text,
}: {
  diff: SnapshotDiff;
  complete: boolean;
  text: DiffText;
}) {
  const { blockers, linkedBlockers } = diff;
  const drift = evaluateSnapshotCommitmentDrift(diff);
  const linkedChanges = linkedBlockers
    ? linkedBlockers.added.length +
      linkedBlockers.cleared.length +
      linkedBlockers.leftRelease.length
    : 0;
  const linkedUnavailable = linkedBlockers?.unavailableEvidence.length ?? 0;
  const differences = diff.added.length + diff.removed.length + diff.changed.length + linkedChanges;
  const blockerChanges =
    blockers.newKeys.length + blockers.clearedKeys.length + blockers.leftReleaseKeys.length;
  return (
    <>
      {diff.hiddenCount > 0 && (
        <p className="scope-note">
          {diff.hiddenCount} saved {plural(diff.hiddenCount, 'issue', 'issues')} can&apos;t be
          compared because {plural(diff.hiddenCount, 'it is', 'they are')} no longer visible to you.
        </p>
      )}
      <p className="muted">
        {diff.added.length} added · {diff.removed.length} no longer in this release ·{' '}
        {diff.changed.length} changed · {diff.unchangedCount} unchanged
      </p>
      {differences === 0 && complete && linkedUnavailable === 0 && <p>{text.noDifferences}</p>}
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
      {linkedBlockers && (
        <>
          <h4>Linked blocker check change</h4>
          {linkedBlockers.unavailableEvidence.map((note, index) => (
            <p className="scope-note" key={`linked-unavailable-${index}`}>
              {note}
            </p>
          ))}
          {linkedChanges > 0 || linkedBlockers.unchanged.length > 0 ? (
            <ul className="finding-list">
              {linkedList('New linked blockers', linkedBlockers.added)}
              {linkedList('No longer linked blockers', linkedBlockers.cleared)}
              {linkedList('Linked blockers that left the release', linkedBlockers.leftRelease)}
              {linkedList('Still linked blockers', linkedBlockers.unchanged)}
            </ul>
          ) : (
            linkedBlockers.unavailableEvidence.length === 0 && (
              <p>No matching linked blockers on either side.</p>
            )
          )}
          {linkedBlockers.notEvaluated.length > 0 && (
            <details className="unevaluated-issues">
              <summary>
                Not-evaluated linked blockers: {linkedBlockers.notEvaluated.length}{' '}
                {plural(linkedBlockers.notEvaluated.length, 'item', 'items')}
              </summary>
              <ul>
                {linkedBlockers.notEvaluated.map((item, index) => (
                  <li key={`${item.scope}:${index}`}>
                    {item.scope}: {item.reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      <h4>Commitment and scope drift</h4>
      {drift.items.length > 0 ? (
        <ul className="finding-list">
          {drift.items.map((item) => (
            <li key={item.id}>
              <strong>{item.title}</strong> ({item.severity}, advisory · 0 score impact) —{' '}
              {item.explanation} (Before: {item.before} · After: {item.after})
            </li>
          ))}
        </ul>
      ) : complete &&
        drift.notEvaluatedItems.length === 0 &&
        drift.unavailableEvidence.length === 0 ? (
        <p>
          No commitment, status regression, or scope drift detected in compared snapshot issues.
        </p>
      ) : (
        <p>
          No confirmed commitment drift in evaluated issues; partial or unavailable evidence was not
          evaluated.
        </p>
      )}
      {drift.notEvaluatedItems.length > 0 && (
        <details className="unevaluated-issues">
          <summary>
            Snapshot drift not evaluated: {drift.notEvaluatedItems.length}{' '}
            {plural(drift.notEvaluatedItems.length, 'item', 'items')}
          </summary>
          <ul>
            {drift.notEvaluatedItems.map((item, index) => (
              <li key={`drift-not-eval:${index}`}>{item}</li>
            ))}
          </ul>
        </details>
      )}
      {diff.added.length > 0 && (
        <>
          <h4>{text.addedHeading}</h4>
          <ul>
            {diff.added.map((issue) => (
              <li key={issue.id}>
                {issue.key} — {issue.summary} ({issue.status})
              </li>
            ))}
          </ul>
        </>
      )}
      {diff.removedSuppressed ? (
        <p className="muted">{text.suppressedNote}</p>
      ) : (
        diff.removed.length > 0 && (
          <>
            <h4>No longer in this release</h4>
            <ul>
              {diff.removed.map((issue) => (
                <li key={issue.id}>
                  {issue.key} — {issue.summary} ({text.removedSuffix})
                </li>
              ))}
            </ul>
          </>
        )
      )}
      {diff.changed.length > 0 && (
        <>
          <h4>Changed</h4>
          <div className="table-scroll">
            <table>
              <caption className="sr-only">Changed issues</caption>
              <thead>
                <tr>
                  <th>Issue</th>
                  <th>Field</th>
                  <th>{text.beforeColumn}</th>
                  <th>{text.afterColumn}</th>
                </tr>
              </thead>
              <tbody>
                {diff.changed.flatMap(({ issue, changes }) =>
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
    </>
  );
}

/** Both sides are timestamped; the collected side is never called "current" without its time. */
export function ComparisonDetails({
  comparison,
  nowMs,
}: {
  comparison: SnapshotComparison;
  nowMs: number;
}) {
  const { current } = comparison;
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
      <DiffBody
        diff={comparison}
        complete={
          !current.partial && comparison.hiddenCount === 0 && comparison.notFoundInLoadedCount === 0
        }
        text={{
          noDifferences: 'No differences between the snapshot and the issues collected now.',
          addedHeading: 'Added since the snapshot',
          removedSuffix: 'as saved',
          suppressedNote:
            'No longer in this release: not reported, because not every current issue was loaded.',
          beforeColumn: 'In snapshot',
          afterColumn: 'Collected now',
        }}
      />
    </section>
  );
}

/** Two saved snapshots: both timestamped, and neither is presented as current Jira data. */
export function PairComparisonDetails({
  comparison,
  nowMs,
}: {
  comparison: SnapshotPairComparison;
  nowMs: number;
}) {
  const { before, after } = comparison;
  return (
    <section aria-label="Snapshot to snapshot comparison">
      <h3>Comparison between snapshots</h3>
      <p className="snapshot-banner" role="note">
        Snapshot saved {time(before.savedAt)} ({snapshotAge(before.savedAt, nowMs)}) compared with
        snapshot saved {time(after.savedAt)} ({snapshotAge(after.savedAt, nowMs)}). Neither is
        current Jira data.
      </p>
      {after.partial && (
        <p className="scope-note" role="alert">
          Partial: the later snapshot holds only part of the release. Issues no longer in this
          release are not reported.
          {comparison.notFoundInLoadedCount > 0 &&
            ` ${comparison.notFoundInLoadedCount} ${plural(comparison.notFoundInLoadedCount, 'issue', 'issues')} from the earlier snapshot ${plural(comparison.notFoundInLoadedCount, 'is', 'are')} not in the later one.`}
        </p>
      )}
      {before.partial && (
        <p className="scope-note">
          The earlier snapshot was partial, so issues shown as added may already have been in the
          release when it was saved.
        </p>
      )}
      <DiffBody
        diff={comparison}
        complete={
          !after.partial && comparison.hiddenCount === 0 && comparison.notFoundInLoadedCount === 0
        }
        text={{
          noDifferences: 'No differences between the two snapshots.',
          addedHeading: 'Added between the snapshots',
          removedSuffix: 'in the earlier snapshot',
          suppressedNote:
            'No longer in this release: not reported, because the later snapshot holds only part of the release.',
          beforeColumn: 'Earlier snapshot',
          afterColumn: 'Later snapshot',
        }}
      />
    </section>
  );
}

export function compareMessage(
  result: Exclude<SnapshotCompareResult, { state: 'available' }>,
): string {
  switch (result.state) {
    case 'not-found':
      return 'Comparison unavailable: this snapshot no longer exists or has expired.';
    case 'unreadable':
      return "Comparison unavailable: this snapshot can't be displayed (unsupported or damaged format).";
    default:
      return storageMessage(result.state, 'Comparison unavailable', 'read');
  }
}

export function pairCompareMessage(
  result: Exclude<SnapshotPairCompareResult, { state: 'available' }>,
): string {
  switch (result.state) {
    case 'not-found':
      return `Comparison unavailable: the ${result.side} snapshot no longer exists or has expired.`;
    case 'unreadable':
      return `Comparison unavailable: the ${result.side} snapshot can't be displayed (unsupported or damaged format).`;
    default:
      return storageMessage(result.state, 'Comparison unavailable', 'read');
  }
}
