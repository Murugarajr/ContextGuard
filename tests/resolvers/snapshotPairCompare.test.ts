import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import type { JiraIssueData, JiraReader } from '../../src/backend/collectors/jira.types';
import { createSnapshotHandlers } from '../../src/backend/resolvers/snapshot.resolver';
import { snapshotKey } from '../../src/backend/storage/releaseSnapshot';
import { ReleaseSnapshotService } from '../../src/backend/storage/snapshotService';
import {
  SnapshotStorageError,
  type SnapshotStore,
  type StoredEntry,
} from '../../src/backend/storage/snapshotStore';
import type { SnapshotPairComparison } from '../../src/shared/types/snapshot';
import { issue, makeJira } from '../fixtures/jira';

const EARLIER = Date.parse('2026-11-10T09:00:00.000Z');
const LATER = Date.parse('2026-11-12T09:00:00.000Z');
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

function memoryStore() {
  const data = new Map<string, StoredEntry>();
  const store = {
    create: vi.fn(async (key: string, value: unknown) => {
      data.set(key, { key, value: structuredClone(value) });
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
const range = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => jiraIssue(String(from + index)));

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

/** Jira confirms every requested ID as visible except `hidden`, with a complete result. */
function visibleExcept(jira: JiraReader, hidden: string[] = []) {
  vi.mocked(jira.searchIds).mockImplementation(async (jql: string) => ({
    issues: /id in \(([^)]*)\)/
      .exec(jql)![1]!
      .split(',')
      .filter((id) => !hidden.includes(id))
      .map((id) => ({ id })),
    isLast: true,
  }));
}

type Side = { issues: JiraIssueData[]; partial?: boolean };

/** Saves an earlier and a later snapshot, then resets every count so only the compare is measured. */
async function twoSnapshots(earlier: Side, later: Side) {
  const jira = makeJira();
  const { store, data } = memoryStore();
  let clock = EARLIER;
  let random = 0;
  const service = new ReleaseSnapshotService(
    new JiraReleaseCollector(jira),
    store,
    () => clock,
    () => (++random).toString(16).padStart(32, '0'),
  );
  const handlers = createSnapshotHandlers(service);
  const save = async (side: Side, at: number) => {
    clock = at;
    if (side.partial)
      vi.mocked(jira.search)
        .mockResolvedValueOnce({ issues: side.issues, isLast: false, nextPageToken: 'p2' })
        .mockResolvedValueOnce({ issues: [], isLast: false, nextPageToken: 'p3' });
    else vi.mocked(jira.search).mockResolvedValueOnce({ issues: side.issues, isLast: true });
    const result = await handlers.saveSnapshot({ payload, context });
    if (!result.ok || result.data.state !== 'saved') throw new Error('Expected a saved snapshot');
    return result.data.snapshot.snapshotId;
  };
  const earlierId = await save(earlier, EARLIER);
  const laterId = await save(later, LATER);
  for (const name of JIRA_METHODS) vi.mocked(jira[name]).mockClear();
  for (const fn of Object.values(store)) fn.mockClear();
  visibleExcept(jira);
  const compare = (snapshotId = laterId, otherSnapshotId = earlierId) =>
    handlers.compareSnapshots({ payload: { ...payload, snapshotId, otherSnapshotId }, context });
  return { jira, store, data, service, earlierId, laterId, compare };
}

async function comparison(result: Promise<unknown>): Promise<SnapshotPairComparison> {
  const value = (await result) as {
    ok: boolean;
    data?: { state: string; comparison?: SnapshotPairComparison };
  };
  if (!value.ok || value.data?.state !== 'available' || !value.data.comparison)
    throw new Error(`Expected a comparison, got ${JSON.stringify(value)}`);
  return value.data.comparison;
}

const storeCalls = (store: ReturnType<typeof memoryStore>['store']) => ({
  create: store.create.mock.calls.length,
  read: store.read.mock.calls.length,
  list: store.list.mock.calls.length,
  remove: store.remove.mock.calls.length,
});

describe('snapshot-to-snapshot comparison: requests', () => {
  it('4 Jira requests (one visibility search) and exactly 2 storage reads; no issue search', async () => {
    const { jira, store, compare, earlierId, laterId } = await twoSnapshots(
      { issues: [jiraIssue('101'), jiraIssue('102')] },
      { issues: [jiraIssue('102'), jiraIssue('103')] },
    );
    const result = await comparison(compare());
    expect(result.before.snapshotId).toBe(earlierId);
    expect(result.after.snapshotId).toBe(laterId);
    expect(jiraRequests(jira)).toBe(4);
    expect(jira.search).not.toHaveBeenCalled();
    expect(jira.searchIds).toHaveBeenCalledTimes(1);
    expect(jira.searchIds).toHaveBeenCalledWith('project = 100 AND id in (101,102,103)', undefined);
    expect(jira.permissions).toHaveBeenCalledWith('100');
    expect(storeCalls(store)).toEqual({ create: 0, read: 2, list: 0, remove: 0 });
    // Access is re-checked before storage is read.
    expect(vi.mocked(jira.version).mock.invocationCallOrder[0]!).toBeLessThan(
      store.read.mock.invocationCallOrder[0]!,
    );
  });

  it('3 Jira requests and 2 storage reads when both snapshots are empty', async () => {
    const { jira, store, compare } = await twoSnapshots({ issues: [] }, { issues: [] });
    const result = await comparison(compare());
    expect(result.unchangedCount).toBe(0);
    expect(jiraRequests(jira)).toBe(3);
    expect(jira.searchIds).not.toHaveBeenCalled();
    expect(storeCalls(store)).toEqual({ create: 0, read: 2, list: 0, remove: 0 });
  });

  it('5 Jira requests: more than 100 combined IDs are split into two visibility searches', async () => {
    const { jira, compare } = await twoSnapshots(
      { issues: range(1000, 100) },
      { issues: range(1050, 100) },
    );
    const result = await comparison(compare());
    expect(jiraRequests(jira)).toBe(5);
    const searched = vi
      .mocked(jira.searchIds)
      .mock.calls.map(([jql]) => /id in \(([^)]*)\)/.exec(jql)![1]!.split(','));
    expect(searched.map((ids) => ids.length)).toEqual([100, 50]);
    expect(new Set(searched.flat()).size).toBe(150);
    expect(result.added).toHaveLength(50);
    expect(result.removed).toHaveLength(50);
    expect(result.unchangedCount).toBe(50);
    expect(result.hiddenCount).toBe(0);
  });

  it('refuses the same snapshot twice before any request', async () => {
    const { jira, store, compare, laterId } = await twoSnapshots(
      { issues: [jiraIssue('101')] },
      { issues: [jiraIssue('101')] },
    );
    expect(await compare(laterId, laterId)).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
    expect(jiraRequests(jira)).toBe(0);
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 0 });
  });

  it('validates both snapshot IDs and touches no storage when access is denied', async () => {
    const { jira, store, compare, laterId } = await twoSnapshots({ issues: [] }, { issues: [] });
    expect(await compare(laterId, '../x')).toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' },
    });
    expect(jiraRequests(jira)).toBe(0);
    vi.mocked(jira.permissions).mockResolvedValue({
      permissions: { BROWSE_PROJECTS: { havePermission: false } },
    });
    expect(await compare()).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 0 });
  });
});

describe('snapshot-to-snapshot comparison: ordering, changes and visibility', () => {
  it('treats the earlier save as "before" whatever the argument order', async () => {
    const { compare, earlierId, laterId } = await twoSnapshots(
      { issues: [jiraIssue('101')] },
      { issues: [jiraIssue('101', { summary: 'Renamed' }), jiraIssue('102')] },
    );
    const forward = await comparison(compare(earlierId, laterId));
    const reverse = await comparison(compare(laterId, earlierId));
    expect(reverse).toEqual(forward);
    expect(forward.before.savedAt).toBe(new Date(EARLIER).toISOString());
    expect(forward.after.savedAt).toBe(new Date(LATER).toISOString());
    expect(forward.added.map((i) => i.id)).toEqual(['102']);
    expect(forward.changed[0]!.changes).toEqual([
      { field: 'summary', before: 'Verify refund receipt', after: 'Renamed' },
    ]);
  });

  it('reports field and blocker changes between the snapshots, never storing anything', async () => {
    const { compare, data, store } = await twoSnapshots(
      { issues: [jiraIssue('101', { labels: ['release-blocker'] }), jiraIssue('102')] },
      {
        issues: [
          jiraIssue('101', { labels: ['release-blocker'], resolution: { id: '1', name: 'Done' } }),
          jiraIssue('102', { labels: ['release-blocker'] }),
        ],
      },
    );
    const before = JSON.stringify([...data.values()]);
    const result = await comparison(compare());
    expect(result.blockers).toEqual({
      newKeys: ['PAY-102'],
      clearedKeys: ['PAY-101'],
      unchangedKeys: [],
      leftReleaseKeys: [],
    });
    expect(result.changed.map(({ issue: i }) => i.key)).toEqual(['PAY-101', 'PAY-102']);
    expect(store.create).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
    expect(JSON.stringify([...data.values()])).toBe(before);
    expect(log).not.toHaveBeenCalled();
  });

  it('excludes an issue hidden on either side, or both, from both sides and counts it once', async () => {
    const { jira, compare } = await twoSnapshots(
      {
        issues: [
          jiraIssue('101', { summary: 'SENTINELEARLIERONLY' }),
          jiraIssue('102'),
          jiraIssue('103', { summary: 'SENTINELBOTHEARLIER', labels: ['release-blocker'] }),
        ],
      },
      {
        issues: [
          jiraIssue('102'),
          jiraIssue('103', { summary: 'SENTINELBOTHLATER' }),
          jiraIssue('104', { summary: 'SENTINELLATERONLY', labels: ['release-blocker'] }),
        ],
      },
    );
    visibleExcept(jira, ['101', '103', '104']);
    const result = await comparison(compare());
    expect(result.hiddenCount).toBe(3);
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.changed).toEqual([]);
    expect(result.unchangedCount).toBe(1);
    expect(result.blockers).toEqual({
      newKeys: [],
      clearedKeys: [],
      unchangedKeys: [],
      leftReleaseKeys: [],
    });
    const text = JSON.stringify(result);
    expect(text).not.toContain('SENTINEL');
    for (const key of ['PAY-101', 'PAY-103', 'PAY-104']) expect(text).not.toContain(key);
  });

  it.each([
    ['the only visibility search', range(1000, 2), range(1000, 2), 1],
    ['the second of two visibility searches', range(1000, 100), range(1100, 20), 2],
  ])('fails closed with no content when %s is not confirmed complete', async (_, a, b, calls) => {
    const { jira, compare } = await twoSnapshots(
      { issues: a.map((i) => ({ ...i, fields: { ...i.fields, summary: 'SENTINELSAVED' } })) },
      { issues: b },
    );
    let call = 0;
    vi.mocked(jira.searchIds).mockImplementation(async (jql: string) => {
      call++;
      const ids = /id in \(([^)]*)\)/.exec(jql)![1]!.split(',');
      // isLast: false without a continuation token cannot be followed, so it is incomplete.
      return call === calls
        ? { issues: ids.map((id) => ({ id })), isLast: false }
        : { issues: ids.map((id) => ({ id })), isLast: true };
    });
    const result = await compare();
    expect(result).toMatchObject({ ok: false, error: { code: 'UPSTREAM_ERROR' } });
    expect(jira.searchIds).toHaveBeenCalledTimes(calls);
    expect(JSON.stringify(result)).not.toContain('SENTINEL');
    expect(JSON.stringify(result)).not.toContain('PAY-10');
  });
});

describe('snapshot-to-snapshot comparison: partial snapshots', () => {
  it('suppresses "no longer in this release" when the later snapshot is partial', async () => {
    const { compare } = await twoSnapshots(
      { issues: [jiraIssue('101'), jiraIssue('102')] },
      { issues: [jiraIssue('101')], partial: true },
    );
    const result = await comparison(compare());
    expect(result.after.partial).toBe(true);
    expect(result.before.partial).toBe(false);
    expect(result.removedSuppressed).toBe(true);
    expect(result.removed).toEqual([]);
    expect(result.notFoundInLoadedCount).toBe(1);
  });

  it('still reports removals when only the earlier snapshot is partial, and marks it', async () => {
    const { compare } = await twoSnapshots(
      { issues: [jiraIssue('101'), jiraIssue('102')], partial: true },
      { issues: [jiraIssue('101'), jiraIssue('103')] },
    );
    const result = await comparison(compare());
    expect(result.before.partial).toBe(true);
    expect(result.after.partial).toBe(false);
    expect(result.removedSuppressed).toBe(false);
    expect(result.removed.map((i) => i.id)).toEqual(['102']);
    expect(result.added.map((i) => i.id)).toEqual(['103']);
  });
});

describe('snapshot-to-snapshot comparison: failure states', () => {
  it.each(['earlier', 'later'] as const)(
    'names the %s snapshot when it no longer exists, without asking Jira about issues',
    async (side) => {
      const { jira, data, compare, earlierId, laterId } = await twoSnapshots(
        { issues: [jiraIssue('101')] },
        { issues: [jiraIssue('101')] },
      );
      data.delete(snapshotKey('100', version, side === 'earlier' ? earlierId : laterId));
      expect(await compare()).toEqual({ ok: true, data: { state: 'not-found', side } });
      expect(jira.searchIds).not.toHaveBeenCalled();
    },
  );

  it.each(['earlier', 'later'] as const)(
    'names the %s snapshot when it is damaged, logging a closed code',
    async (side) => {
      const { jira, data, compare, earlierId, laterId } = await twoSnapshots(
        { issues: [jiraIssue('101')] },
        { issues: [jiraIssue('101')] },
      );
      const key = snapshotKey('100', version, side === 'earlier' ? earlierId : laterId);
      data.set(key, { key, value: { schemaVersion: 1, damaged: true } });
      expect(await compare()).toEqual({ ok: true, data: { state: 'unreadable', side } });
      expect(jira.searchIds).not.toHaveBeenCalled();
      expect(log).toHaveBeenCalledWith(
        JSON.stringify({ event: 'snapshot_unreadable', reason: 'damaged' }),
      );
    },
  );

  it('reports storage failures explicitly with a closed code and no Jira visibility search', async () => {
    const { jira, store, compare } = await twoSnapshots(
      { issues: [jiraIssue('101')] },
      { issues: [jiraIssue('101')] },
    );
    store.read.mockRejectedValueOnce(new SnapshotStorageError('unavailable'));
    expect(await compare()).toEqual({ ok: true, data: { state: 'storage-unavailable' } });
    store.read
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new SnapshotStorageError('rate-limited'));
    expect(await compare()).toEqual({ ok: true, data: { state: 'rate-limited' } });
    expect(jira.searchIds).not.toHaveBeenCalled();
    expect(log.mock.calls.map((call) => call[0])).toEqual([
      JSON.stringify({
        event: 'snapshot_storage_failed',
        operation: 'compare-snapshots',
        reason: 'unavailable',
      }),
      JSON.stringify({
        event: 'snapshot_storage_failed',
        operation: 'compare-snapshots',
        reason: 'rate-limited',
      }),
    ]);
  });

  it('compares linked blockers between snapshots and excludes hidden issues from linked deltas', async () => {
    const blocked113 = {
      id: '21',
      type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { id: '114', key: 'PAY-114' },
    };
    const outward114 = {
      id: '21',
      type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: { id: '113', key: 'PAY-113' },
    };
    const hiddenBlock115 = {
      id: '22',
      type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { id: '115', key: 'PAY-115' },
    };

    const { jira, compare } = await twoSnapshots(
      {
        issues: [
          jiraIssue('113', { issuelinks: [blocked113] }),
          jiraIssue('114', { issuelinks: [outward114] }),
        ],
      },
      {
        issues: [
          jiraIssue('113', { issuelinks: [blocked113, hiddenBlock115] }),
          jiraIssue('114', {
            issuelinks: [outward114],
            resolution: { id: '1', name: 'Done' },
          }),
          jiraIssue('115', { issuelinks: [] }),
        ],
      },
    );
    visibleExcept(jira, ['115']);
    const result = await comparison(compare());
    expect(result.linkedBlockers?.cleared).toEqual([
      {
        pairId: '113:114',
        issueKey: 'PAY-113',
        blockerIssueKey: 'PAY-114',
        label: 'PAY-114 blocks PAY-113',
      },
    ]);
    expect(result.linkedBlockers?.added).toEqual([]);
    expect(JSON.stringify(result)).not.toContain('PAY-115');
  });
});
