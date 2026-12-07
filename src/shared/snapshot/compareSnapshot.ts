import { evaluateOpenBlockers, evaluateOpenBlockersDetailed } from '../risk/openBlockers';
import type { ReleaseIssue } from '../types/release';
import type {
  ChangedIssue,
  ComparedField,
  FieldChange,
  LinkedBlockerDelta,
  LinkedBlockerEntry,
  SnapshotDiff,
  SnapshotIssue,
  SnapshotLinkedBlocker,
  SnapshotLinkedBlockerNotEvaluated,
  SnapshotLinkedBlockerState,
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

const LINKED_PAIR_COMPARE = (
  a: { blockerIssueKey: string; issueKey: string },
  b: { blockerIssueKey: string; issueKey: string },
) => a.blockerIssueKey.localeCompare(b.blockerIssueKey) || a.issueKey.localeCompare(b.issueKey);

const UNAVAILABLE_LINKS_REASON = 'Issue link evidence unavailable.';

/** Captures deduplicated linked-blocker evidence from collected Jira issues without storing raw links or PII. */
export function buildLinkedBlockerState(
  issues: readonly ReleaseIssue[],
): SnapshotLinkedBlockerState {
  const unique = new Map(issues.map((issue) => [issue.id, issue]));
  if (unique.size === 0) {
    return { linkEvidence: 'available', findings: [], notEvaluated: [] };
  }

  let availableLinks = 0;
  let partialLinks = 0;
  for (const issue of unique.values()) {
    const state = issue.jiraContext?.links.state;
    if (state === 'available') availableLinks++;
    else if (state === 'partial') partialLinks++;
  }
  const linkEvidence: SnapshotLinkedBlockerState['linkEvidence'] =
    availableLinks === 0 && partialLinks === 0
      ? 'unavailable'
      : partialLinks > 0 || availableLinks < unique.size
        ? 'partial'
        : 'available';

  const report = evaluateOpenBlockersDetailed([...unique.values()]);
  const findings: SnapshotLinkedBlocker[] = report.linkedFindings
    .filter((f) => Boolean(f.blockerIssueId && f.blockerIssueKey))
    .map((finding) => {
      const blockerIssueId = finding.blockerIssueId!;
      const blockerIssueKey = finding.blockerIssueKey!;
      return {
        id: `${finding.issueId}:${blockerIssueId}`,
        issueId: finding.issueId,
        issueKey: finding.issueKey,
        blockerIssueId,
        blockerIssueKey,
        blockerStatus: unique.get(blockerIssueId)?.status ?? 'Status unavailable',
        relationship: 'blocks',
      };
    })
    .sort(LINKED_PAIR_COMPARE);

  const seenNotEval = new Set<string>();
  const notEvaluated: SnapshotLinkedBlockerNotEvaluated[] = [];
  for (const ev of report.linkedEvaluations) {
    if (ev.outcome !== 'not-evaluated') continue;
    if (linkEvidence === 'unavailable' && ev.reason === UNAVAILABLE_LINKS_REASON) continue;
    const scope = ev.targetIssueKey
      ? `${ev.issueKey} -> ${ev.targetIssueKey}`
      : ev.targetIssueId
        ? `${ev.issueKey} -> ${ev.targetIssueId}`
        : ev.issueKey;
    const dedupeKey = `${ev.issueId}:${ev.targetIssueId ?? ''}:${ev.reason}`;
    if (seenNotEval.has(dedupeKey)) continue;
    seenNotEval.add(dedupeKey);
    notEvaluated.push({
      issueId: ev.issueId,
      issueKey: ev.issueKey,
      ...(ev.targetIssueId !== undefined ? { targetIssueId: ev.targetIssueId } : {}),
      ...(ev.targetIssueKey !== undefined ? { targetIssueKey: ev.targetIssueKey } : {}),
      scope,
      reason: ev.reason,
    });
  }
  notEvaluated.sort((a, b) => a.scope.localeCompare(b.scope) || a.reason.localeCompare(b.reason));

  return { linkEvidence, findings, notEvaluated };
}

/** Excludes any linked blocker or target involving issues hidden from the current viewer. */
export function filterVisibleLinkedBlockers(
  state: SnapshotLinkedBlockerState,
  visibleIds: ReadonlySet<string>,
  hiddenIds: ReadonlySet<string> = new Set(),
): SnapshotLinkedBlockerState {
  return {
    linkEvidence: state.linkEvidence,
    findings: state.findings.filter(
      (item) => visibleIds.has(item.issueId) && visibleIds.has(item.blockerIssueId),
    ),
    notEvaluated: state.notEvaluated.filter(
      (item) =>
        visibleIds.has(item.issueId) && (!item.targetIssueId || !hiddenIds.has(item.targetIssueId)),
    ),
  };
}

const toEntry = (item: SnapshotLinkedBlocker): LinkedBlockerEntry => ({
  pairId: item.id,
  issueKey: item.issueKey,
  blockerIssueKey: item.blockerIssueKey,
  label: `${item.blockerIssueKey} blocks ${item.issueKey}`,
});

function hasNotEvaluatedTarget(
  state: SnapshotLinkedBlockerState,
  finding: SnapshotLinkedBlocker,
): boolean {
  return state.notEvaluated.some(
    (item) =>
      item.issueId === finding.issueId &&
      (item.targetIssueId === finding.blockerIssueId || item.targetIssueId === undefined),
  );
}

/** Compares linked-blocker findings across two sides without inferring state from unavailable links. */
export function compareLinkedBlockers(input: {
  before: SnapshotLinkedBlockerState;
  after: SnapshotLinkedBlockerState;
  afterIssueIds: ReadonlySet<string>;
  removedIds: ReadonlySet<string>;
  removedSuppressed: boolean;
  beforeLabel?: string;
  afterLabel?: string;
}): LinkedBlockerDelta {
  const beforeLabel = input.beforeLabel ?? 'Saved snapshot';
  const afterLabel = input.afterLabel ?? 'Current release collection';
  const unavailableEvidence: string[] = [];

  if (input.before.linkEvidence === 'unavailable') {
    unavailableEvidence.push(
      `${beforeLabel} does not contain linked-blocker evidence; linked-blocker changes cannot be confirmed against it.`,
    );
  } else if (input.before.linkEvidence === 'partial') {
    unavailableEvidence.push(`${beforeLabel} has partial issue-link evidence.`);
  }
  if (input.after.linkEvidence === 'unavailable') {
    unavailableEvidence.push(
      `${afterLabel} does not contain linked-blocker evidence; linked-blocker changes cannot be confirmed.`,
    );
  } else if (input.after.linkEvidence === 'partial') {
    unavailableEvidence.push(`${afterLabel} has partial issue-link evidence.`);
  }

  const seenNotEval = new Set<string>();
  const notEvaluated: SnapshotLinkedBlockerNotEvaluated[] = [];
  for (const item of [...input.before.notEvaluated, ...input.after.notEvaluated]) {
    const dedupeKey = `${item.scope}:${item.reason}`;
    if (seenNotEval.has(dedupeKey)) continue;
    seenNotEval.add(dedupeKey);
    notEvaluated.push(item);
  }
  notEvaluated.sort((a, b) => a.scope.localeCompare(b.scope) || a.reason.localeCompare(b.reason));

  if (input.before.linkEvidence === 'unavailable' || input.after.linkEvidence === 'unavailable') {
    return {
      added: [],
      cleared: [],
      unchanged: [],
      leftRelease: [],
      notEvaluated,
      unavailableEvidence,
    };
  }

  const beforeMap = new Map(input.before.findings.map((item) => [item.id, item]));
  const afterMap = new Map(input.after.findings.map((item) => [item.id, item]));

  const added: LinkedBlockerEntry[] = [];
  const cleared: LinkedBlockerEntry[] = [];
  const unchanged: LinkedBlockerEntry[] = [];
  const leftRelease: LinkedBlockerEntry[] = [];

  for (const [id, item] of afterMap) {
    if (beforeMap.has(id)) unchanged.push(toEntry(item));
    else added.push(toEntry(item));
  }
  for (const [id, item] of beforeMap) {
    if (afterMap.has(id)) continue;
    if (input.removedSuppressed && !input.afterIssueIds.has(item.issueId)) continue;
    if (input.removedIds.has(item.issueId)) {
      leftRelease.push(toEntry(item));
      continue;
    }
    if (hasNotEvaluatedTarget(input.after, item)) continue;
    if (input.afterIssueIds.has(item.issueId)) cleared.push(toEntry(item));
  }

  added.sort(LINKED_PAIR_COMPARE);
  cleared.sort(LINKED_PAIR_COMPARE);
  unchanged.sort(LINKED_PAIR_COMPARE);
  leftRelease.sort(LINKED_PAIR_COMPARE);

  return {
    added,
    cleared,
    unchanged,
    leftRelease,
    notEvaluated,
    unavailableEvidence,
  };
}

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
  beforeLinkedBlockers?: SnapshotLinkedBlockerState;
  afterLinkedBlockers?: SnapshotLinkedBlockerState;
  beforeLabel?: string;
  afterLabel?: string;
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

  const linkedBlockers =
    input.beforeLinkedBlockers || input.afterLinkedBlockers
      ? compareLinkedBlockers({
          before: input.beforeLinkedBlockers ?? {
            linkEvidence: 'unavailable',
            findings: [],
            notEvaluated: [],
          },
          after: input.afterLinkedBlockers ?? {
            linkEvidence: 'unavailable',
            findings: [],
            notEvaluated: [],
          },
          afterIssueIds: new Set(current.keys()),
          removedIds: new Set(removed.map((i) => i.id)),
          removedSuppressed,
          beforeLabel: input.beforeLabel,
          afterLabel: input.afterLabel,
        })
      : undefined;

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
    ...(linkedBlockers !== undefined ? { linkedBlockers } : {}),
  };
}
