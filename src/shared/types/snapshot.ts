import type { ContextField, JiraResolution, ReleaseOption } from './release';

/** Saved release snapshots are historical copies of a Jira issue list, never current data. */
export const SNAPSHOT_LIMITS = { ttlDays: 90, perRelease: 10, maxIssues: 100 } as const;

/** A saved issue row. Deliberately excludes the assignee and any other person, description,
 * comment, description reference or link data. */
export type SnapshotIssue = {
  id: string;
  key: string;
  summary: string;
  status: string;
  statusCategory?: string;
  type: string;
  labels: ContextField<string[]>;
  resolution: ContextField<JiraResolution | null>;
  url: string;
  collectedAt: string;
};

export type SnapshotCoverage = {
  pagesRetrieved: number;
  issuesSaved: number;
  /** True when Jira reported more issues than the snapshot holds. */
  hasMore: boolean;
  firstCollectedAt: string;
  lastCollectedAt: string;
};

/** Whether storage reports the expiry the app asked for: within one day of the saved expiry
 * ("confirmed"), none or an unparsable time ("missing"), or a different time ("mismatch"). */
export type StorageExpiry = 'confirmed' | 'missing' | 'mismatch';

export type SnapshotSummary = {
  snapshotId: string;
  savedAt: string;
  expiresAt: string;
  issueCount: number;
  hasMore: boolean;
  /** Set by a listing, which reads storage metadata. Absent on a just-saved snapshot: a save
   * makes no extra storage read to check it. */
  storageExpiry?: StorageExpiry;
};

export type SnapshotStorageFailure = 'storage-unavailable' | 'rate-limited';

export type SnapshotListResult =
  | {
      state: 'available';
      snapshots: SnapshotSummary[];
      /** IDs of stored snapshots that cannot be displayed (damaged or unsupported format). */
      unreadable: string[];
      expiredCount: number;
      /** True when storage holds more entries than one listing returns. */
      moreStored: boolean;
    }
  | { state: SnapshotStorageFailure };

/** Saved issues the viewer can still see plus compact linked-blocker evidence. */
export type SnapshotLinkedBlocker = {
  /** Deterministic pair identity `${issueId}:${blockerIssueId}`. */
  id: string;
  issueId: string;
  issueKey: string;
  blockerIssueId: string;
  blockerIssueKey: string;
  blockerStatus: string;
  relationship: string;
};

export type SnapshotLinkedBlockerNotEvaluated = {
  issueId: string;
  issueKey: string;
  targetIssueId?: string;
  targetIssueKey?: string;
  scope: string;
  reason: string;
};

export type SnapshotLinkedBlockerState = {
  linkEvidence: 'available' | 'partial' | 'unavailable';
  findings: SnapshotLinkedBlocker[];
  notEvaluated: SnapshotLinkedBlockerNotEvaluated[];
};

export type SnapshotView = {
  snapshotId: string;
  release: ReleaseOption;
  savedAt: string;
  expiresAt: string;
  coverage: SnapshotCoverage;
  /** Only saved issues that Jira confirms the viewer can still see. */
  issues: SnapshotIssue[];
  /** Saved issues withheld because the viewer can no longer see them. No content is returned. */
  hiddenCount: number;
  /** Compact linked-blocker evidence filtered by viewer visibility; absent on legacy snapshots. */
  linkedBlockers?: SnapshotLinkedBlockerState;
};

export type SnapshotViewResult =
  | { state: 'available'; snapshot: SnapshotView }
  | { state: 'not-found' }
  | { state: 'unreadable' }
  | { state: SnapshotStorageFailure };

export type SnapshotSaveResult =
  | { state: 'saved'; snapshot: SnapshotSummary }
  | { state: 'refused'; reason: 'limit-reached' | 'too-large' }
  | { state: SnapshotStorageFailure };

export type SnapshotDeleteResult = { state: 'deleted' } | { state: SnapshotStorageFailure };

/** Fields compared between a saved issue and the same issue (by ID) collected now. */
export type ComparedField =
  'key' | 'summary' | 'status' | 'statusCategory' | 'resolution' | 'labels';

/** Display text on both sides; only fields the snapshot view already shows. */
export type FieldChange = { field: ComparedField; before: string; after: string };

export type ChangedIssue = { issue: SnapshotIssue; changes: FieldChange[] };

/** Blocker findings by issue key, using the label-based rule on both sides. */
export type BlockerDelta = {
  /** Blocker now, not in the snapshot (including issues added since). */
  newKeys: string[];
  /** Blocker in the snapshot, still in the release, no longer a blocker. */
  clearedKeys: string[];
  unchangedKeys: string[];
  /** Blocker in the snapshot whose issue has left the release. Empty when coverage is partial. */
  leftReleaseKeys: string[];
};

export type LinkedBlockerEntry = {
  pairId: string;
  issueKey: string;
  blockerIssueKey: string;
  label: string;
};

export type LinkedBlockerDelta = {
  /** Confirmed linked blockers on the after side that were not confirmed on the before side. */
  added: LinkedBlockerEntry[];
  /** Confirmed on the before side whose blocked issue stayed in the release, no longer confirmed. */
  cleared: LinkedBlockerEntry[];
  unchanged: LinkedBlockerEntry[];
  /** Confirmed on the before side whose blocked issue left the release. Empty when suppressed. */
  leftRelease: LinkedBlockerEntry[];
  /** Linked blockers on either side that could not be evaluated due to external/partial evidence. */
  notEvaluated: SnapshotLinkedBlockerNotEvaluated[];
  /** Explicit unavailable-evidence disclosures (for example, legacy snapshot or missing link fields). */
  unavailableEvidence: string[];
};

/** The difference between a "before" and an "after" issue list, matched by issue ID. */
export type SnapshotDiff = {
  /** On the after side, not on the before side. */
  added: SnapshotIssue[];
  /** Before-side issues still visible but not on the after side. Always empty when suppressed. */
  removed: SnapshotIssue[];
  /** True when "no longer in this release" is withheld because the after side is partial. */
  removedSuppressed: boolean;
  /** Partial only: visible before-side issues not found on the after side. Counted, never listed. */
  notFoundInLoadedCount: number;
  changed: ChangedIssue[];
  unchangedCount: number;
  /** Saved issues the viewer can no longer see. Counted, never shown. */
  hiddenCount: number;
  blockers: BlockerDelta;
  linkedBlockers?: LinkedBlockerDelta;
};

/** Computed on request and never stored. The current side is collected as the invoking user. */
export type SnapshotComparison = SnapshotDiff & {
  snapshotId: string;
  savedAt: string;
  /** True when Jira reported more issues than the snapshot holds when it was saved. */
  snapshotPartial: boolean;
  current: {
    firstCollectedAt: string;
    lastCollectedAt: string;
    pagesRetrieved: number;
    /** True when the current release has more issues than were loaded. */
    partial: boolean;
  };
};

export type SnapshotCompareResult =
  | { state: 'available'; comparison: SnapshotComparison }
  | { state: 'not-found' }
  | { state: 'unreadable' }
  | { state: SnapshotStorageFailure };

/** One side of a snapshot-to-snapshot comparison. */
export type SnapshotSideInfo = {
  snapshotId: string;
  savedAt: string;
  /** True when Jira reported more issues than this snapshot holds when it was saved. */
  partial: boolean;
};

/** Two saved snapshots of one release, earlier as "before". Never stored; no Jira collection. */
export type SnapshotPairComparison = SnapshotDiff & {
  before: SnapshotSideInfo;
  after: SnapshotSideInfo;
};

/** Which of the two requested snapshots a failure refers to, by save time. */
export type SnapshotSide = 'earlier' | 'later';

export type SnapshotPairCompareResult =
  | { state: 'available'; comparison: SnapshotPairComparison }
  | { state: 'not-found'; side: SnapshotSide }
  | { state: 'unreadable'; side: SnapshotSide }
  | { state: SnapshotStorageFailure };
