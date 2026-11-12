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

export type SnapshotSummary = {
  snapshotId: string;
  savedAt: string;
  expiresAt: string;
  issueCount: number;
  hasMore: boolean;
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

/** Blocker findings by issue key, using the existing rule on both sides. */
export type BlockerDelta = {
  /** Blocker now, not in the snapshot (including issues added since). */
  newKeys: string[];
  /** Blocker in the snapshot, still in the release, no longer a blocker. */
  clearedKeys: string[];
  unchangedKeys: string[];
  /** Blocker in the snapshot whose issue has left the release. Empty when coverage is partial. */
  leftReleaseKeys: string[];
};

/** Computed on request and never stored. The current side is collected as the invoking user. */
export type SnapshotComparison = {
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
  /** In the release now, not in the snapshot. */
  added: SnapshotIssue[];
  /** Saved issues still visible but no longer in the release. Always empty when partial. */
  removed: SnapshotIssue[];
  /** True when "no longer in this release" is withheld because current coverage is partial. */
  removedSuppressed: boolean;
  /** Partial only: visible saved issues not found on the loaded pages. Counted, never listed. */
  notFoundInLoadedCount: number;
  changed: ChangedIssue[];
  unchangedCount: number;
  /** Saved issues the viewer can no longer see. Counted, never shown. */
  hiddenCount: number;
  blockers: BlockerDelta;
};

export type SnapshotCompareResult =
  | { state: 'available'; comparison: SnapshotComparison }
  | { state: 'not-found' }
  | { state: 'unreadable' }
  | { state: SnapshotStorageFailure };
