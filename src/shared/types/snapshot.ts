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
