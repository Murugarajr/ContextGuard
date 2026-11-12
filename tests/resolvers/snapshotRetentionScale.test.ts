import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import type { JiraIssueData, JiraReader } from '../../src/backend/collectors/jira.types';
import { createSnapshotHandlers } from '../../src/backend/resolvers/snapshot.resolver';
import {
  MAX_SNAPSHOT_BYTES,
  STORAGE_EXPIRY_TOLERANCE_MS,
  isExpired,
  serializedBytes,
  storageExpiryState,
} from '../../src/backend/storage/releaseSnapshot';
import { ReleaseSnapshotService } from '../../src/backend/storage/snapshotService';
import type { SnapshotStore, StoredEntry } from '../../src/backend/storage/snapshotStore';
import type {
  SnapshotComparison,
  SnapshotListResult,
  SnapshotPairComparison,
} from '../../src/shared/types/snapshot';
import { issue, makeJira } from '../fixtures/jira';

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const EXPIRES = new Date(NOW + 90 * DAY).toISOString();
const context = { accountId: 'user-1', cloudId: 'cloud-1', extension: { project: { id: '100' } } };
const version = { kind: 'version', id: '42' } as const;
const payload = { release: version };

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  log.mockRestore();
});

/** In-memory store. `expireTime` decides what storage reports as each entry's expiry. */
function memoryStore(expireTime: (ttlDays: number) => string | undefined = () => undefined) {
  const data = new Map<string, StoredEntry>();
  const store = {
    create: vi.fn(async (key: string, value: unknown, ttlDays: number) => {
      data.set(key, { key, value: structuredClone(value), expireTime: expireTime(ttlDays) });
    }),
    read: vi.fn(async (key: string) => data.get(key)),
    list: vi.fn(async (prefix: string, limit: number) => {
      const entries = [...data.values()].filter((entry) => entry.key.startsWith(prefix));
      return { entries: entries.slice(0, limit), more: entries.length > limit };
    }),
    remove: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  } satisfies SnapshotStore;
  return { store, data };
}

const jiraIssue = (id: string, extra: Partial<JiraIssueData['fields']> = {}): JiraIssueData => ({
  ...issue,
  id,
  key: `PAY-${id}`,
  fields: { ...issue.fields, labels: [], resolution: null, ...extra },
});
const range = (from: number, count: number, extra: Partial<JiraIssueData['fields']> = {}) =>
  Array.from({ length: count }, (_, index) => jiraIssue(String(from + index), extra));

const JIRA_METHODS = [
  'project',
  'serverInfo',
  'permissions',
  'issueTypes',
  'versions',
  'version',
  'issue',
  'search',
  'searchIds',
] as const;
const jiraRequests = (jira: JiraReader) =>
  JIRA_METHODS.reduce((total, name) => total + vi.mocked(jira[name]).mock.calls.length, 0);
const clearCounts = (jira: JiraReader, store: ReturnType<typeof memoryStore>['store']) => {
  for (const name of JIRA_METHODS) vi.mocked(jira[name]).mockClear();
  for (const fn of Object.values(store)) fn.mockClear();
};

function setup(expireTime?: (ttlDays: number) => string | undefined) {
  const jira = makeJira();
  const { store, data } = memoryStore(expireTime);
  let clock = NOW;
  let random = 0;
  const service = new ReleaseSnapshotService(
    new JiraReleaseCollector(jira),
    store,
    () => clock,
    () => (++random).toString(16).padStart(32, '0'),
  );
  const handlers = createSnapshotHandlers(service);
  const save = async (
    issues: JiraIssueData[],
    options: { at?: number; partial?: boolean } = {},
  ) => {
    clock = options.at ?? NOW;
    if (options.partial)
      vi.mocked(jira.search)
        .mockResolvedValueOnce({ issues: issues.slice(0, 50), isLast: false, nextPageToken: 'p2' })
        .mockResolvedValueOnce({ issues: issues.slice(50), isLast: false, nextPageToken: 'p3' });
    else vi.mocked(jira.search).mockResolvedValueOnce({ issues, isLast: true });
    const result = await handlers.saveSnapshot({ payload, context });
    if (!result.ok || result.data.state !== 'saved') throw new Error('Expected a saved snapshot');
    return result.data.snapshot;
  };
  const list = async () => {
    const result = await handlers.listSnapshots({ payload, context });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a listing');
    return result.data as Extract<SnapshotListResult, { state: 'available' }>;
  };
  return { jira, store, data, handlers, save, list, setClock: (at: number) => (clock = at) };
}

/** Jira confirms every requested ID as visible, with a complete result. */
function allVisible(jira: JiraReader) {
  vi.mocked(jira.searchIds).mockImplementation(async (jql: string) => ({
    issues: /id in \(([^)]*)\)/
      .exec(jql)![1]!
      .split(',')
      .map((id) => ({ id })),
    isLast: true,
  }));
}

describe('storage expiry state', () => {
  const at = (offsetMs: number) => new Date(Date.parse(EXPIRES) + offsetMs).toISOString();

  it('confirms an expiry within one day either side, inclusive', () => {
    expect(STORAGE_EXPIRY_TOLERANCE_MS).toBe(DAY);
    expect(storageExpiryState(EXPIRES, EXPIRES)).toBe('confirmed');
    expect(storageExpiryState(EXPIRES, at(DAY))).toBe('confirmed');
    expect(storageExpiryState(EXPIRES, at(-DAY))).toBe('confirmed');
  });

  it('reports a mismatch one millisecond beyond the tolerance', () => {
    expect(storageExpiryState(EXPIRES, at(DAY + 1))).toBe('mismatch');
    expect(storageExpiryState(EXPIRES, at(-DAY - 1))).toBe('mismatch');
  });

  it.each([undefined, '', 'not-a-date'])('reports %j as missing', (value) => {
    expect(storageExpiryState(EXPIRES, value)).toBe('missing');
  });

  it('treats a snapshot as expired when either date has passed, and ignores an unparsable one', () => {
    const past = new Date(NOW - 1).toISOString();
    const future = new Date(NOW + DAY).toISOString();
    expect(isExpired({ expiresAt: future }, past, NOW)).toBe(true);
    expect(isExpired({ expiresAt: past }, future, NOW)).toBe(true);
    expect(isExpired({ expiresAt: past }, undefined, NOW)).toBe(true);
    expect(isExpired({ expiresAt: future }, 'not-a-date', NOW)).toBe(false);
    expect(isExpired({ expiresAt: future }, new Date(NOW).toISOString(), NOW)).toBe(true);
  });
});

describe('storage expiry in listings', () => {
  it.each([
    ['confirmed', (ttlDays: number) => new Date(NOW + ttlDays * DAY + 60_000).toISOString()],
    ['missing', () => undefined],
    ['mismatch', (ttlDays: number) => new Date(NOW + (ttlDays + 2) * DAY).toISOString()],
  ] as const)(
    'lists a snapshot as %s with the usual 3 Jira requests and 1 listing',
    async (state, expireTime) => {
      const { jira, store, save, list } = setup(expireTime);
      const saved = await save([jiraIssue('101')]);
      expect(saved).not.toHaveProperty('storageExpiry');
      clearCounts(jira, store);
      const result = await list();
      expect(result.snapshots.map((s) => s.storageExpiry)).toEqual([state]);
      expect(jiraRequests(jira)).toBe(3);
      expect(store.list).toHaveBeenCalledTimes(1);
      expect(store.read).not.toHaveBeenCalled();
    },
  );

  it('keeps hiding a snapshot whose storage expiry has passed even though its saved expiry has not', async () => {
    const { save, list, setClock } = setup(() => new Date(NOW + DAY).toISOString());
    await save([jiraIssue('101')]);
    setClock(NOW + 2 * DAY);
    const result = await list();
    expect(result.snapshots).toEqual([]);
    expect(result.expiredCount).toBe(1);
  });

  it('keeps hiding a snapshot whose saved expiry has passed when storage reports none', async () => {
    const { save, list, setClock } = setup(() => undefined);
    await save([jiraIssue('101')]);
    setClock(NOW + 91 * DAY);
    const result = await list();
    expect(result.snapshots).toEqual([]);
    expect(result.expiredCount).toBe(1);
  });

  it('still lists a snapshot whose storage expiry is unparsable, flagged as missing', async () => {
    const { save, list } = setup(() => 'not-a-date');
    await save([jiraIssue('101')]);
    expect((await list()).snapshots.map((s) => s.storageExpiry)).toEqual(['missing']);
  });
});

describe('scale and partial snapshots, end to end through the resolvers', () => {
  it('keeps a snapshot of 100 issues with 255-character summaries and many labels under 200 KiB', async () => {
    const summary = 'S'.repeat(250);
    const labels = Array.from({ length: 10 }, (_, i) => `label-${i}-${'x'.repeat(20)}`);
    const { data, save } = setup();
    const issues = Array.from({ length: 100 }, (_, i) =>
      jiraIssue(String(100000 + i), { summary: `${summary}${String(i).padStart(5, '0')}`, labels }),
    );
    const saved = await save(issues, { partial: true });
    expect(saved.issueCount).toBe(100);
    expect(saved.hasMore).toBe(true);
    const bytes = serializedBytes([...data.values()][0]!.value);
    expect(bytes).toBeGreaterThan(50 * 1024);
    expect(bytes).toBeLessThan(MAX_SNAPSHOT_BYTES);
  });

  it('saves exactly 100 issues over two pages, the second final with no token, as a complete snapshot', async () => {
    const { jira, store, data, handlers } = setup();
    const issues = range(1000, 100);
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: issues.slice(0, 50), isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: issues.slice(50), isLast: true });
    const result = await handlers.saveSnapshot({ payload, context });
    if (!result.ok || result.data.state !== 'saved') throw new Error('Expected a saved snapshot');
    expect(result.data.snapshot).toMatchObject({ issueCount: 100, hasMore: false });
    const stored = [...data.values()][0]!.value as {
      coverage: { pagesRetrieved: number; issuesSaved: number; hasMore: boolean };
    };
    expect(stored.coverage).toMatchObject({ pagesRetrieved: 2, issuesSaved: 100, hasMore: false });
    // 3 access/scope checks + 2 search pages; one listing and one create.
    expect(jira.search).toHaveBeenCalledTimes(2);
    expect(jiraRequests(jira)).toBe(5);
    expect(store.list).toHaveBeenCalledTimes(1);
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  it('compares with exactly 100 current issues over two final pages as complete, listing a visible removal', async () => {
    const { jira, store, handlers, save } = setup();
    const saved = await save(range(1000, 100));
    clearCounts(jira, store);
    // Current release: 1001..1100. Saved 1000 is absent from it but still visible.
    const current = range(1001, 100);
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: current.slice(0, 50), isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: current.slice(50), isLast: true });
    allVisible(jira);
    const result = await handlers.compareSnapshot({
      payload: { ...payload, snapshotId: saved.snapshotId },
      context,
    });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a comparison');
    const comparison: SnapshotComparison = result.data.comparison;
    expect(comparison.current).toMatchObject({ pagesRetrieved: 2, partial: false });
    expect(comparison.removedSuppressed).toBe(false);
    expect(comparison.notFoundInLoadedCount).toBe(0);
    expect(comparison.removed.map((i) => i.id)).toEqual(['1000']);
    expect(comparison.added.map((i) => i.id)).toEqual(['1100']);
    expect(comparison.unchangedCount).toBe(99);
    expect(comparison.hiddenCount).toBe(0);
    expect(jira.searchIds).toHaveBeenCalledTimes(1);
    expect(jira.searchIds).toHaveBeenCalledWith('project = 100 AND id in (1000)', undefined);
    // 3 access/scope checks + 2 search pages + 1 visibility search; one storage read.
    expect(jiraRequests(jira)).toBe(6);
    expect(store.read).toHaveBeenCalledTimes(1);
  });

  it('compares a partial snapshot with a 3-page current release on the partial path', async () => {
    const { jira, handlers, save, store } = setup();
    const saved = await save(range(1000, 100), { partial: true });
    clearCounts(jira, store);
    // Page 3 exists but is never fetched: collection stops at 2 pages with more remaining.
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: range(1010, 50), isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: range(1060, 50), isLast: false, nextPageToken: 'p3' });
    allVisible(jira);
    const result = await handlers.compareSnapshot({
      payload: { ...payload, snapshotId: saved.snapshotId },
      context,
    });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a comparison');
    const comparison: SnapshotComparison = result.data.comparison;
    expect(jira.search).toHaveBeenCalledTimes(2);
    expect(comparison.snapshotPartial).toBe(true);
    expect(comparison.current).toMatchObject({ pagesRetrieved: 2, partial: true });
    expect(comparison.removedSuppressed).toBe(true);
    expect(comparison.removed).toEqual([]);
    expect(comparison.notFoundInLoadedCount).toBe(10);
    expect(comparison.added.map((i) => i.id)).toEqual(range(1100, 10).map((i) => i.id));
    expect(comparison.unchangedCount).toBe(90);
    // 3 access checks + 2 pages + 1 visibility search for the 10 missing issues.
    expect(jiraRequests(jira)).toBe(6);
  });

  it('compares two 100-issue snapshots with 200 combined IDs in two visibility searches', async () => {
    const { jira, handlers, save, store } = setup();
    const earlier = await save(range(1000, 100), { at: NOW - DAY });
    const later = await save(range(2000, 100), { at: NOW });
    clearCounts(jira, store);
    allVisible(jira);
    const result = await handlers.compareSnapshots({
      payload: { ...payload, snapshotId: later.snapshotId, otherSnapshotId: earlier.snapshotId },
      context,
    });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a comparison');
    const comparison: SnapshotPairComparison = result.data.comparison;
    expect(vi.mocked(jira.searchIds).mock.calls.map(([jql]) => jql.split(',').length)).toEqual([
      100, 100,
    ]);
    expect(jiraRequests(jira)).toBe(5);
    expect(store.read).toHaveBeenCalledTimes(2);
    expect(comparison.before.snapshotId).toBe(earlier.snapshotId);
    expect(comparison.added).toHaveLength(100);
    expect(comparison.removed).toHaveLength(100);
    expect(comparison.unchangedCount).toBe(0);
    expect(comparison.hiddenCount).toBe(0);
    expect(log).not.toHaveBeenCalled();
  });
});
