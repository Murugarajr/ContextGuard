import { evaluateOpenBlockers } from '../risk/openBlockers';
import type { ReleaseIssue } from '../types/release';
import type {
  BlockerDelta,
  ChangedIssue,
  ComparedField,
  FieldChange,
  SnapshotIssue,
} from '../types/snapshot';

/** A saved issue presented to the existing blocker rule. It carries no description data. */
export const asReleaseIssue = (issue: SnapshotIssue): ReleaseIssue => ({
  ...issue,
  descriptionReferences: { state: 'unavailable', reason: 'missing' },
  evidence: { source: 'jira', type: 'jira-issue', objectKey: issue.key, url: issue.url },
});

export const labelsText = (issue: SnapshotIssue): string =>
  issue.labels.state !== 'available'
    ? `Unavailable (${issue.labels.reason})`
    : issue.labels.value.length === 0
      ? 'No labels'
      : issue.labels.value.join(', ');

export const resolutionText = (issue: SnapshotIssue): string =>
  issue.resolution.state !== 'available'
    ? `Unavailable (${issue.resolution.reason})`
    : (issue.resolution.value?.name ?? 'Unresolved');

/** Each field has a comparison value (label order is ignored) and a display text. */
const FIELDS: readonly {
  field: ComparedField;
  compare: (issue: SnapshotIssue) => string;
  display: (issue: SnapshotIssue) => string;
}[] = [
  { field: 'key', compare: (i) => i.key, display: (i) => i.key },
  { field: 'summary', compare: (i) => i.summary, display: (i) => i.summary },
  { field: 'status', compare: (i) => i.status, display: (i) => i.status },
  {
    field: 'statusCategory',
    compare: (i) => i.statusCategory ?? '',
    display: (i) => i.statusCategory ?? 'Unavailable',
  },
  {
    field: 'resolution',
    compare: (i) =>
      i.resolution.state !== 'available'
        ? `unavailable:${i.resolution.reason}`
        : i.resolution.value === null
          ? 'unresolved'
          : `resolved:${i.resolution.value.id}`,
    display: resolutionText,
  },
  {
    field: 'labels',
    compare: (i) =>
      i.labels.state !== 'available'
        ? `unavailable:${i.labels.reason}`
        : JSON.stringify([...new Set(i.labels.value)].sort()),
    display: labelsText,
  },
];

export function fieldChanges(before: SnapshotIssue, after: SnapshotIssue): FieldChange[] {
  return FIELDS.filter(({ compare }) => compare(before) !== compare(after)).map(
    ({ field, display }) => ({ field, before: display(before), after: display(after) }),
  );
}

const blockerIds = (issues: readonly SnapshotIssue[]) =>
  new Set(evaluateOpenBlockers(issues.map(asReleaseIssue)).findings.map((f) => f.issueId));

export type SnapshotDiff = {
  added: SnapshotIssue[];
  removed: SnapshotIssue[];
  removedSuppressed: boolean;
  notFoundInLoadedCount: number;
  changed: ChangedIssue[];
  unchangedCount: number;
  hiddenCount: number;
  blockers: BlockerDelta;
};

/**
 * Compares saved issues with issues collected now, matched by issue ID.
 *
 * `visibleMissingIds` lists saved issues absent from `current` that Jira confirmed the viewer can
 * still see. Any other absent saved issue is hidden: it is counted and its content never returned.
 * When `currentPartial` is true an absent issue may sit on an unloaded page, so nothing is reported
 * as having left the release; such issues are only counted.
 */
export function compareSnapshot(input: {
  saved: readonly SnapshotIssue[];
  current: readonly SnapshotIssue[];
  currentPartial: boolean;
  visibleMissingIds: ReadonlySet<string>;
}): SnapshotDiff {
  const saved = new Map(input.saved.map((issue) => [issue.id, issue]));
  const current = new Map(input.current.map((issue) => [issue.id, issue]));

  const added = [...current.values()].filter((issue) => !saved.has(issue.id));
  const changed: ChangedIssue[] = [];
  let unchangedCount = 0;
  const missingVisible: SnapshotIssue[] = [];
  let hiddenCount = 0;
  for (const before of saved.values()) {
    const after = current.get(before.id);
    if (after) {
      const changes = fieldChanges(before, after);
      if (changes.length > 0) changed.push({ issue: after, changes });
      else unchangedCount++;
    } else if (input.visibleMissingIds.has(before.id)) {
      missingVisible.push(before);
    } else {
      hiddenCount++;
    }
  }
  const removedSuppressed = input.currentPartial;
  const removed = removedSuppressed ? [] : missingVisible;

  // Hidden issues never contribute to either side of the blocker comparison.
  const savedBlockers = blockerIds([...saved.values()].filter((i) => current.has(i.id)));
  const leftBlockers = removedSuppressed ? new Set<string>() : blockerIds(removed);
  const currentBlockers = blockerIds([...current.values()]);
  const keyOf = (id: string) => (current.get(id) ?? saved.get(id))!.key;
  const keys = (ids: Iterable<string>) => [...ids].map(keyOf).sort();

  return {
    added,
    removed,
    removedSuppressed,
    notFoundInLoadedCount: removedSuppressed ? missingVisible.length : 0,
    changed,
    unchangedCount,
    hiddenCount,
    blockers: {
      newKeys: keys([...currentBlockers].filter((id) => !savedBlockers.has(id))),
      clearedKeys: keys([...savedBlockers].filter((id) => !currentBlockers.has(id))),
      unchangedKeys: keys([...savedBlockers].filter((id) => currentBlockers.has(id))),
      leftReleaseKeys: keys(leftBlockers),
    },
  };
}
