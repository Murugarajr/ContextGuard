import { randomUUID } from 'node:crypto';
import type { ReleaseSelection } from '../../shared/types/release';
import {
  buildLinkedBlockerState,
  compareSnapshot,
  filterVisibleLinkedBlockers,
} from '../../shared/snapshot/compareSnapshot';
import type {
  SnapshotIssue,
  SnapshotPairCompareResult,
  SnapshotSide,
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
  type StoredSnapshot,
} from './releaseSnapshot';
import { SnapshotStorageError, type SnapshotStore } from './snapshotStore';
import { AppError } from '../utils/errors';

/** One ID-only visibility search accepts at most this many IDs. */
const VISIBILITY_BATCH = 100;

type Operation = 'save' | 'list' | 'view' | 'compare' | 'compare-snapshots' | 'delete';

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
 * saved issues are missing from the current pages),
 * compare-snapshots 3 to 5 (3 access/scope + 0 to 2 ID-only visibility searches of at most 100
 * IDs each over both snapshots' issues; no issue collection).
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
        snapshots.push(toSummary(parsed.snapshot, { expireTime: entry.expireTime }));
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
    const hiddenIds = new Set(
      snapshot.issues.filter((issue) => !visible.has(issue.id)).map((issue) => issue.id),
    );
    const linkedBlockers = snapshot.linkedBlockers
      ? filterVisibleLinkedBlockers(snapshot.linkedBlockers, visible, hiddenIds)
      : undefined;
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
        ...(linkedBlockers !== undefined ? { linkedBlockers } : {}),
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
    const visibleSavedIds = new Set([...currentIds, ...visibleMissingIds]);
    const hiddenSavedIds = new Set(
      snapshot.issues.filter((issue) => !visibleSavedIds.has(issue.id)).map((issue) => issue.id),
    );
    const beforeLinkedBlockers = filterVisibleLinkedBlockers(
      snapshot.linkedBlockers ?? { linkEvidence: 'unavailable', findings: [], notEvaluated: [] },
      visibleSavedIds,
      hiddenSavedIds,
    );
    const afterLinkedBlockers = buildLinkedBlockerState(collection.issues);
    const diff = compareSnapshot({
      saved: snapshot.issues,
      current,
      currentPartial: collection.hasMore,
      visibleMissingIds,
      beforeLinkedBlockers,
      afterLinkedBlockers,
      beforeLabel: 'Saved snapshot',
      afterLabel: 'Current release collection',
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

  /**
   * Compares two saved snapshots of one release. The earlier save is always "before", whatever
   * the argument order. Both sides come from storage; Jira is only asked which saved issues the
   * viewer can still see, and an issue hidden on either side is excluded from both and counted once.
   */
  async compareSnapshots(
    projectId: string,
    selection: ReleaseSelection,
    firstId: string,
    secondId: string,
  ): Promise<SnapshotPairCompareResult> {
    if (firstId === secondId)
      throw new AppError('INVALID_INPUT', 'Choose two different snapshots to compare.');
    // Snapshot IDs start with the zero-padded save time, so they sort chronologically.
    const ids = [firstId, secondId].sort();
    const sides: SnapshotSide[] = ['earlier', 'later'];
    await this.collector.snapshotScope(projectId, selection);
    const entries = [];
    try {
      for (const id of ids)
        entries.push(await this.store.read(snapshotKey(projectId, selection, id)));
    } catch (error) {
      return storageFailure('compare-snapshots', error);
    }
    const nowMs = this.now();
    const snapshots: StoredSnapshot[] = [];
    for (const [index, side] of sides.entries()) {
      const entry = entries[index];
      if (!entry) return { state: 'not-found', side };
      const parsed = parseStoredSnapshot(entry.value, {
        projectId,
        selection,
        snapshotId: ids[index]!,
      });
      if (isExpired(parsed.ok ? parsed.snapshot : undefined, entry.expireTime, nowMs))
        return { state: 'not-found', side };
      if (!parsed.ok) {
        logUnreadable(parsed.reason);
        return { state: 'unreadable', side };
      }
      snapshots.push(parsed.snapshot);
    }
    // Order by the stored save time; the ID order is only used to name a failed side.
    const [before, after] = snapshots.sort(
      (a, b) => a.savedAt.localeCompare(b.savedAt) || a.snapshotId.localeCompare(b.snapshotId),
    ) as [StoredSnapshot, StoredSnapshot];

    const allIds = [
      ...new Set([...before.issues, ...after.issues].map((issue: SnapshotIssue) => issue.id)),
    ];
    const visible = new Set<string>();
    // Each batch fails closed unless Jira confirms a complete result.
    for (let start = 0; start < allIds.length; start += VISIBILITY_BATCH)
      for (const id of await this.collector.visibleIssueIds(
        projectId,
        allIds.slice(start, start + VISIBILITY_BATCH),
      ))
        visible.add(id);
    const beforeIssues = before.issues.filter((issue) => visible.has(issue.id));
    const afterIssues = after.issues.filter((issue) => visible.has(issue.id));
    const hiddenIds = new Set(allIds.filter((id) => !visible.has(id)));
    const beforeLinkedBlockers = filterVisibleLinkedBlockers(
      before.linkedBlockers ?? { linkEvidence: 'unavailable', findings: [], notEvaluated: [] },
      visible,
      hiddenIds,
    );
    const afterLinkedBlockers = filterVisibleLinkedBlockers(
      after.linkedBlockers ?? { linkEvidence: 'unavailable', findings: [], notEvaluated: [] },
      visible,
      hiddenIds,
    );
    const diff = compareSnapshot({
      saved: beforeIssues,
      current: afterIssues,
      currentPartial: after.coverage.hasMore,
      // Every remaining before-side issue is visible; hidden ones were removed above.
      visibleMissingIds: new Set(beforeIssues.map((issue) => issue.id)),
      beforeLinkedBlockers,
      afterLinkedBlockers,
      beforeLabel: 'Earlier snapshot',
      afterLabel: 'Later snapshot',
    });
    const side = (snapshot: StoredSnapshot) => ({
      snapshotId: snapshot.snapshotId,
      savedAt: snapshot.savedAt,
      partial: snapshot.coverage.hasMore,
    });
    return {
      state: 'available',
      comparison: {
        before: side(before),
        after: side(after),
        ...diff,
        hiddenCount: allIds.length - visible.size,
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
