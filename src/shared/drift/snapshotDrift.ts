import type { SnapshotCommitmentDriftItem, SnapshotDriftSummary } from '../types/drift';
import type { SnapshotDiff } from '../types/snapshot';

const normalizeText = (value: string): string => value.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Evaluates deterministic scope, status-regression, and blocker drift over an already-computed
 * SnapshotDiff without modifying SnapshotIssue schema or inferring unseen changes.
 */
export function evaluateSnapshotCommitmentDrift(diff: SnapshotDiff): SnapshotDriftSummary {
  const items: SnapshotCommitmentDriftItem[] = [];
  const notEvaluatedSet = new Set<string>();

  for (const entry of diff.changed) {
    const { issue, changes } = entry;
    const statusCatChange = changes.find((change) => change.field === 'statusCategory');
    const statusNameChange = changes.find((change) => change.field === 'status');
    const summaryChange = changes.find((change) => change.field === 'summary');

    const beforeStatusCat = statusCatChange
      ? statusCatChange.before.toLowerCase()
      : (issue.statusCategory?.toLowerCase() ?? 'unavailable');
    const afterStatusCat = statusCatChange
      ? statusCatChange.after.toLowerCase()
      : (issue.statusCategory?.toLowerCase() ?? 'unavailable');

    if (statusCatChange) {
      if (beforeStatusCat === 'unavailable' || afterStatusCat === 'unavailable') {
        notEvaluatedSet.add(
          `${issue.key}: status category unavailable on one side to verify completion regression.`,
        );
      } else if (beforeStatusCat === 'done' && afterStatusCat !== 'done') {
        const beforeStatus = statusNameChange?.before ?? statusCatChange.before;
        const afterStatus = statusNameChange?.after ?? statusCatChange.after;
        items.push({
          id: `done-regression:${issue.id}`,
          kind: 'done-regression',
          severity: 'high',
          issueKey: issue.key,
          title: `Completion regression: ${issue.key}`,
          explanation: `${issue.key} was Done (${beforeStatus}) in the snapshot and is now ${afterStatus}.`,
          before: beforeStatus,
          after: afterStatus,
        });
      }
    }

    if (
      summaryChange &&
      normalizeText(summaryChange.before) !== normalizeText(summaryChange.after)
    ) {
      if (beforeStatusCat === 'unavailable') {
        notEvaluatedSet.add(
          `${issue.key}: summary changed since the snapshot, but prior status category is unavailable.`,
        );
      } else if (beforeStatusCat === 'done' || beforeStatusCat === 'indeterminate') {
        const phaseLabel = beforeStatusCat === 'done' ? 'Done' : 'In Progress';
        items.push({
          id: `summary-changed:${issue.id}`,
          kind: 'summary-changed',
          severity: 'medium',
          issueKey: issue.key,
          title: `Scope summary changed on ${phaseLabel} issue: ${issue.key}`,
          explanation: `${issue.key} was already ${phaseLabel} in the snapshot when its summary changed.`,
          before: summaryChange.before,
          after: summaryChange.after,
        });
      }
    }
  }

  for (const key of diff.blockers.newKeys) {
    items.push({
      id: `blocker-introduced:label:${key}`,
      kind: 'blocker-introduced',
      severity: 'high',
      issueKey: key,
      title: `Release blocker added since snapshot: ${key}`,
      explanation: `${key} carries an unresolved release-blocker label that was not present in the compared snapshot subset.`,
      before: 'Not a release blocker',
      after: 'Release blocker',
    });
  }

  if (diff.linkedBlockers) {
    for (const linked of diff.linkedBlockers.added) {
      items.push({
        id: `blocker-introduced:linked:${linked.pairId}`,
        kind: 'blocker-introduced',
        severity: 'high',
        issueKey: linked.issueKey,
        title: `Linked blocker introduced since snapshot: ${linked.label}`,
        explanation: `Confirmed in-release blocker link "${linked.label}" is present now and was not present in the snapshot.`,
        before: 'Absent',
        after: linked.label,
      });
    }
    for (const item of diff.linkedBlockers.notEvaluated) {
      notEvaluatedSet.add(`${item.scope}: ${item.reason}`);
    }
  }

  if (diff.hiddenCount > 0) {
    notEvaluatedSet.add(
      `${diff.hiddenCount} saved issue(s) could not be evaluated for commitment drift because they are no longer visible.`,
    );
  }
  if (diff.removedSuppressed) {
    notEvaluatedSet.add(
      'Removed-issue commitment checks were withheld because current release retrieval is partial.',
    );
  }

  const evaluatedCount =
    diff.unchangedCount +
    diff.changed.length +
    diff.blockers.newKeys.length +
    diff.blockers.unchangedKeys.length +
    (diff.linkedBlockers
      ? diff.linkedBlockers.added.length + diff.linkedBlockers.unchanged.length
      : 0);

  return {
    evaluatedCount,
    notEvaluatedItems: [...notEvaluatedSet],
    unavailableEvidence: [...(diff.linkedBlockers?.unavailableEvidence ?? [])],
    items,
    scoreImpact: 0,
  };
}
