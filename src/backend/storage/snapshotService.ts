import { randomUUID } from 'node:crypto';
import type { ReleaseSelection } from '../../shared/types/release';
import { compareSnapshot } from '../../shared/snapshot/compareSnapshot';
import type {
  SnapshotCompareResult,
  SnapshotDeleteResult,
  SnapshotListResult,
  SnapshotSaveResult,
  SnapshotStorageFailure,
  SnapshotSummary,
  SnapshotViewResult,
} from '../../shared/types/snapshot';
import type { JiraReleaseCollector } from '../collectors/jira.collector';
import {
  MAX_SNAPSHOT_BYTES,
  MAX_SNAPSHOTS_PER_RELEASE,
  SNAPSHOT_LIST_LIMIT,
  SNAPSHOT_SEARCH_PAGES,
  SNAPSHOT_TTL_DAYS,
  buildSnapshot,
  isExpired,
  newSnapshotId,
  parseStoredSnapshot,
  releasePrefix,
  serializedBytes,
  snapshotIdFromKey,
  snapshotIssue,
  snapshotKey,
  toSummary,
} from './releaseSnapshot';
import { SnapshotStorageError, type SnapshotStore } from './snapshotStore';

type Operation = 'save' | 'list' | 'view' | 'compare' | 'delete';

/** Logs carry closed codes only: never keys, IDs, issue content or storage error detail. */
function storageFailure(operation: Operation, error: unknown): { state: SnapshotStorageFailure } {
  if (!(error instanceof SnapshotStorageError)) throw error;
  console.error(
    JSON.stringify({ event: 'snapshot_storage_failed', operation, reason: error.reason }),
  );
  return { state: error.reason === 'rate-limited' ? 'rate-limited' : 'storage-unavailable' };
}

const logUnreadable = (reason: 'unsupported-schema' | 'damaged') =>
  console.error(JSON.stringify({ event: 'snapshot_unreadable', reason }));

/**
 * Jira requests per operation (all as the invoking user, before any storage access):
 * save 4 or 5 (3 access/scope + 1 or 2 search pages; 3 when refused at the limit),
 * list 3, view 4 (3 when the snapshot holds no issues), delete 3,
 * compare 4 to 6 (3 access/scope + 1 or 2 search pages + 1 ID-only visibility search only when
 * saved issues are missing from the current pages).
 */
export class ReleaseSnapshotService {
  constructor(
    private readonly collector: JiraReleaseCollector,
    private readonly store: SnapshotStore,
    private readonly now: () => number = () => Date.now(),
    private readonly randomHex: () => string = () => randomUUID().replaceAll('-', ''),
  ) {}

  async save(projectId: string, selection: ReleaseSelection): Promise<SnapshotSaveResult> {
    const { release, clause } = await this.collector.snapshotScope(projectId, selection);
    const prefix = releasePrefix(projectId, selection);
    let listing;
    try {
      listing = await this.store.list(prefix, SNAPSHOT_LIST_LIMIT);
    } catch (error) {
      return storageFailure('save', error);
    }
    const nowMs = this.now();
    const live = listing.entries.filter((entry) => {
      const id = snapshotIdFromKey(entry.key, prefix);
      const parsed =
        id && parseStoredSnapshot(entry.value, { projectId, selection, snapshotId: id });
      return !isExpired(parsed && parsed.ok ? parsed.snapshot : undefined, entry.expireTime, nowMs);
    });
    // Approximate: two concurrent saves can both pass this check. Nothing is deleted automatically.
    if (listing.more || live.length >= MAX_SNAPSHOTS_PER_RELEASE)
      return { state: 'refused', reason: 'limit-reached' };

    const collection = await this.collector.snapshotIssues(
      projectId,
      clause,
      SNAPSHOT_SEARCH_PAGES,
    );
    const savedAt = new Date(this.now());
    const snapshotId = newSnapshotId(savedAt.getTime(), this.randomHex());
    const snapshot = buildSnapshot({ snapshotId, projectId, release, savedAt, collection });
    if (serializedBytes(snapshot) > MAX_SNAPSHOT_BYTES)
      return { state: 'refused', reason: 'too-large' };
    try {
      await this.store.create(
        snapshotKey(projectId, selection, snapshotId),
        snapshot,
        SNAPSHOT_TTL_DAYS,
      );
    } catch (error) {
      return storageFailure('save', error);
    }
    return { state: 'saved', snapshot: toSummary(snapshot) };
  }

  async list(projectId: string, selection: ReleaseSelection): Promise<SnapshotListResult> {
    await this.collector.snapshotScope(projectId, selection);
    const prefix = releasePrefix(projectId, selection);
    let listing;
    try {
      listing = await this.store.list(prefix, SNAPSHOT_LIST_LIMIT);
    } catch (error) {
      return storageFailure('list', error);
    }
    const nowMs = this.now();
    const snapshots: SnapshotSummary[] = [];
    const unreadable: string[] = [];
    let expiredCount = 0;
    for (const entry of listing.entries) {
      const snapshotId = snapshotIdFromKey(entry.key, prefix);
      if (!snapshotId) {
        logUnreadable('damaged');
        continue;
      }
      const parsed = parseStoredSnapshot(entry.value, { projectId, selection, snapshotId });
      if (isExpired(parsed.ok ? parsed.snapshot : undefined, entry.expireTime, nowMs)) {
        expiredCount++;
      } else if (!parsed.ok) {
        logUnreadable(parsed.reason);
        unreadable.push(snapshotId);
      } else {
        snapshots.push(toSummary(parsed.snapshot));
      }
    }
    snapshots.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    return { state: 'available', snapshots, unreadable, expiredCount, moreStored: listing.more };
  }

  async view(
    projectId: string,
    selection: ReleaseSelection,
    snapshotId: string,
  ): Promise<SnapshotViewResult> {
    await this.collector.snapshotScope(projectId, selection);
    let entry;
    try {
      entry = await this.store.read(snapshotKey(projectId, selection, snapshotId));
    } catch (error) {
      return storageFailure('view', error);
    }
    if (!entry) return { state: 'not-found' };
    const parsed = parseStoredSnapshot(entry.value, { projectId, selection, snapshotId });
    if (isExpired(parsed.ok ? parsed.snapshot : undefined, entry.expireTime, this.now()))
      return { state: 'not-found' };
    if (!parsed.ok) {
      logUnreadable(parsed.reason);
      return { state: 'unreadable' };
    }
    const { snapshot } = parsed;
    // Project access alone never releases saved content: each issue must still be visible now.
    const visible = await this.collector.visibleIssueIds(
      projectId,
      snapshot.issues.map((issue) => issue.id),
    );
    const issues = snapshot.issues.filter((issue) => visible.has(issue.id));
    return {
      state: 'available',
      snapshot: {
        snapshotId: snapshot.snapshotId,
        release: snapshot.release,
        savedAt: snapshot.savedAt,
        expiresAt: snapshot.expiresAt,
        coverage: snapshot.coverage,
        issues,
        hiddenCount: snapshot.issues.length - issues.length,
      },
    };
  }

  /** Compares a saved snapshot with the release as the invoking user sees it now. Never stored. */
  async compare(
    projectId: string,
    selection: ReleaseSelection,
    snapshotId: string,
  ): Promise<SnapshotCompareResult> {
    const { clause } = await this.collector.snapshotScope(projectId, selection);
    let entry;
    try {
      entry = await this.store.read(snapshotKey(projectId, selection, snapshotId));
    } catch (error) {
      return storageFailure('compare', error);
    }
    if (!entry) return { state: 'not-found' };
    const parsed = parseStoredSnapshot(entry.value, { projectId, selection, snapshotId });
    if (isExpired(parsed.ok ? parsed.snapshot : undefined, entry.expireTime, this.now()))
      return { state: 'not-found' };
    if (!parsed.ok) {
      logUnreadable(parsed.reason);
      return { state: 'unreadable' };
    }
    const { snapshot } = parsed;
    // A failed collection throws: no partial comparison is ever returned.
    const collection = await this.collector.snapshotIssues(
      projectId,
      clause,
      SNAPSHOT_SEARCH_PAGES,
    );
    const current = collection.issues.map(snapshotIssue);
    const currentIds = new Set(current.map((issue) => issue.id));
    const missing = snapshot.issues.filter((issue) => !currentIds.has(issue.id));
    // No request when nothing is missing; fails closed unless Jira confirms a complete result.
    const visibleMissingIds = await this.collector.visibleIssueIds(
      projectId,
      missing.map((issue) => issue.id),
    );
    const diff = compareSnapshot({
      saved: snapshot.issues,
      current,
      currentPartial: collection.hasMore,
      visibleMissingIds,
    });
    return {
      state: 'available',
      comparison: {
        snapshotId: snapshot.snapshotId,
        savedAt: snapshot.savedAt,
        snapshotPartial: snapshot.coverage.hasMore,
        current: {
          firstCollectedAt: collection.firstCollectedAt,
          lastCollectedAt: collection.lastCollectedAt,
          pagesRetrieved: collection.pagesRetrieved,
          partial: collection.hasMore,
        },
        ...diff,
      },
    };
  }

  async remove(
    projectId: string,
    selection: ReleaseSelection,
    snapshotId: string,
  ): Promise<SnapshotDeleteResult> {
    await this.collector.snapshotScope(projectId, selection);
    try {
      await this.store.remove(snapshotKey(projectId, selection, snapshotId));
    } catch (error) {
      return storageFailure('delete', error);
    }
    return { state: 'deleted' };
  }
}
