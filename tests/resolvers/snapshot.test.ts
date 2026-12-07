import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import type { JiraIssueData, JiraReader } from '../../src/backend/collectors/jira.types';
import { createSnapshotHandlers } from '../../src/backend/resolvers/snapshot.resolver';
import {
  FORGE_KEY_MAX_LENGTH,
  FORGE_KEY_PATTERN,
  MAX_SNAPSHOT_BYTES,
  buildSnapshot,
  newSnapshotId,
  parseStoredSnapshot,
  releasePrefix,
  serializedBytes,
  snapshotIdInput,
  snapshotKey,
  type StoredSnapshot,
} from '../../src/backend/storage/releaseSnapshot';
import { ReleaseSnapshotService } from '../../src/backend/storage/snapshotService';
import {
  SnapshotStorageError,
  type SnapshotStore,
  type StoredEntry,
} from '../../src/backend/storage/snapshotStore';
import { normalizeJiraIssue } from '../../src/backend/collectors/jira.normalization';
import { document } from '../fixtures/descriptions';
import { issue, makeJira } from '../fixtures/jira';

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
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

/** In-memory store with FAIL_IF_EXISTS semantics; calls are recorded for request-count tests. */
function memoryStore() {
  const data = new Map<string, StoredEntry>();
  const store = {
    create: vi.fn(async (key: string, value: unknown) => {
      if (data.has(key)) throw new SnapshotStorageError('unavailable');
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
  fields: {
    ...issue.fields,
    labels: ['release-blocker'],
    resolution: null,
    ...extra,
  },
});

function setup(options: { jira?: JiraReader; random?: () => string } = {}) {
  const jira = options.jira ?? makeJira();
  const { store, data } = memoryStore();
  let counter = 0;
  const service = new ReleaseSnapshotService(
    new JiraReleaseCollector(jira),
    store,
    () => NOW,
    options.random ?? (() => (++counter).toString(16).padStart(32, '0')),
  );
  const handlers = createSnapshotHandlers(service);
  return { jira, store, data, service, handlers };
}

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
const storeCalls = (store: ReturnType<typeof memoryStore>['store']) => ({
  create: store.create.mock.calls.length,
  read: store.read.mock.calls.length,
  list: store.list.mock.calls.length,
  remove: store.remove.mock.calls.length,
});
const clearCounts = (jira: JiraReader, store: ReturnType<typeof memoryStore>['store']) => {
  for (const name of JIRA_METHODS) vi.mocked(jira[name]).mockClear();
  for (const fn of Object.values(store)) fn.mockClear();
};

async function saved(handlers: ReturnType<typeof setup>['handlers']) {
  const result = await handlers.saveSnapshot({ payload, context });
  if (!result.ok || result.data.state !== 'saved') throw new Error('Expected a saved snapshot');
  return result.data.snapshot;
}

describe('snapshot storage keys', () => {
  it('uses the documented Forge key pattern and length limit', () => {
    expect(FORGE_KEY_PATTERN.source).toBe('^(?!\\s+$)[a-zA-Z0-9:._\\s-#]+$');
    expect(FORGE_KEY_MAX_LENGTH).toBe(500);
  });

  it('builds every key and prefix within the Forge key rule and under 500 characters', () => {
    const ids = ['1', '42', '99999999999999999999'];
    const snapshotIds = [
      newSnapshotId(0, '0'.repeat(32)),
      newSnapshotId(NOW, 'abcdef0123456789abcdef0123456789'),
      newSnapshotId(999_999_999_999_999, 'f'.repeat(32)),
    ];
    for (const projectId of ids)
      for (const kind of ['version', 'epic'] as const)
        for (const releaseId of ids) {
          const prefix = releasePrefix(projectId, { kind, id: releaseId });
          expect(prefix).toMatch(FORGE_KEY_PATTERN);
          expect(prefix.length).toBeLessThan(FORGE_KEY_MAX_LENGTH);
          for (const snapshotId of snapshotIds) {
            const key = snapshotKey(projectId, { kind, id: releaseId }, snapshotId);
            expect(key).toMatch(FORGE_KEY_PATTERN);
            expect(key.length).toBeLessThan(FORGE_KEY_MAX_LENGTH);
            expect(key.startsWith(prefix)).toBe(true);
          }
        }
  });

  it('keeps releases apart: release 42 never lists release 420', () => {
    const key420 = snapshotKey(
      '100',
      { kind: 'version', id: '420' },
      newSnapshotId(NOW, 'a'.repeat(32)),
    );
    expect(key420.startsWith(releasePrefix('100', { kind: 'version', id: '42' }))).toBe(false);
    const epic = snapshotKey('100', { kind: 'epic', id: '42' }, newSnapshotId(NOW, 'a'.repeat(32)));
    expect(epic.startsWith(releasePrefix('100', { kind: 'version', id: '42' }))).toBe(false);
  });

  it.each([
    '../x',
    'ABC',
    `${'1'.repeat(15)}-${'A'.repeat(32)}`,
    `${'1'.repeat(16)}-${'a'.repeat(32)}`,
    7,
  ])('rejects the client snapshot ID %j before any key is built', (value) => {
    expect(() => snapshotIdInput(value)).toThrow(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    );
  });

  it('refuses to build keys from invalid parts', () => {
    expect(() => releasePrefix('abc', version)).toThrow();
    expect(() => releasePrefix('100', { kind: 'version', id: '4:2' })).toThrow();
    expect(() => snapshotKey('100', version, 'not-an-id')).toThrow();
  });
});

describe('snapshot contents', () => {
  const sentinelFields = {
    assignee: {
      accountId: 'SENTINELACCOUNT1',
      displayName: 'SENTINELASSIGNEE',
      emailAddress: 'sentinel-assignee@example.com',
    },
    reporter: { accountId: 'SENTINELACCOUNT2', displayName: 'SENTINELREPORTER' },
    description: document({ type: 'text', text: 'SENTINELDESCRIPTION' }),
    comment: {
      comments: [
        {
          id: '1',
          body: document({ type: 'text', text: 'SENTINELCOMMENT' }),
          author: { accountId: 'SENTINELACCOUNT3', displayName: 'SENTINELAUTHOR' },
          created: '2026-11-01T10:00:00.000+0000',
          updated: '2026-11-01T10:00:00.000+0000',
        },
      ],
      total: 1,
      maxResults: 1,
      startAt: 0,
    },
  };

  it('stores no assignee, account ID, email, description or comment text', async () => {
    const raw = jiraIssue('101', sentinelFields);
    // Precondition: the normalized issue really carries the sentinels the builder must drop.
    const normalized = JSON.stringify(normalizeJiraIssue(raw, new Date(NOW).toISOString()));
    for (const sentinel of ['SENTINELASSIGNEE', 'SENTINELACCOUNT1', 'SENTINELCOMMENT'])
      expect(normalized).toContain(sentinel);

    const { jira, handlers, data } = setup();
    vi.mocked(jira.search).mockResolvedValue({ issues: [raw], isLast: true });
    await saved(handlers);
    const stored = JSON.stringify([...data.values()][0]!.value);
    expect(stored.toLowerCase()).not.toContain('sentinel');
    expect(stored).not.toContain('assignee');
    expect(stored).not.toContain('accountId');
    expect(stored).not.toContain('@');
    const value = [...data.values()][0]!.value as StoredSnapshot;
    expect(Object.keys(value.issues[0]!).sort()).toEqual(
      [
        'collectedAt',
        'id',
        'key',
        'labels',
        'resolution',
        'status',
        'statusCategory',
        'summary',
        'type',
        'url',
      ].sort(),
    );
    expect(value.issues[0]!.url).toBe('/browse/PAY-101');
    expect(log).not.toHaveBeenCalled();
  });

  it('round-trips a built snapshot through the strict parser with a 90-day expiry', () => {
    const issues = ['101', '102'].map((id) =>
      normalizeJiraIssue(jiraIssue(id), new Date(NOW).toISOString()),
    );
    const snapshotId = newSnapshotId(NOW, 'a'.repeat(32));
    const snapshot = buildSnapshot({
      snapshotId,
      projectId: '100',
      release: { ...version, title: 'Payments 4.2', status: 'Unreleased' },
      savedAt: new Date(NOW),
      collection: {
        issues,
        pagesRetrieved: 1,
        hasMore: false,
        firstCollectedAt: new Date(NOW).toISOString(),
        lastCollectedAt: new Date(NOW).toISOString(),
      },
    });
    expect(snapshot.expiresAt).toBe(new Date(NOW + 90 * DAY).toISOString());
    expect(
      parseStoredSnapshot(JSON.parse(JSON.stringify(snapshot)), {
        projectId: '100',
        selection: version,
        snapshotId,
      }),
    ).toEqual({ ok: true, snapshot });
  });

  it('keeps at most 100 issues and marks the snapshot partial when more exist', async () => {
    const first = Array.from({ length: 50 }, (_, i) => jiraIssue(String(1000 + i)));
    const second = Array.from({ length: 50 }, (_, i) => jiraIssue(String(2000 + i)));
    const { jira, handlers, data } = setup();
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: first, isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: second, isLast: false, nextPageToken: 'p3' });
    const summary = await saved(handlers);
    expect(summary).toMatchObject({ issueCount: 100, hasMore: true });
    const value = [...data.values()][0]!.value as StoredSnapshot;
    expect(value.coverage).toMatchObject({ pagesRetrieved: 2, issuesSaved: 100, hasMore: true });
    expect(jira.search).toHaveBeenCalledTimes(2);
  });
});

describe('snapshot size and rate budget', () => {
  it('accepts exactly 200 KiB and refuses one byte more', () => {
    const exact = { a: 'x'.repeat(MAX_SNAPSHOT_BYTES - 8) };
    expect(serializedBytes(exact)).toBe(MAX_SNAPSHOT_BYTES);
    expect(serializedBytes({ a: `${exact.a}x` })).toBe(MAX_SNAPSHOT_BYTES + 1);
  });

  it('keeps a maximum-size write within 21 of the 4,000 write units of 10 KB allowed per minute (each request rounded up)', () => {
    expect(Math.ceil(MAX_SNAPSHOT_BYTES / 10_000)).toBe(21);
  });

  it('refuses an oversized snapshot before writing anything', async () => {
    const labels = Array.from({ length: 10 }, (_, i) => `${i}`.padEnd(255, 'x'));
    const issues = Array.from({ length: 100 }, (_, i) => jiraIssue(String(1000 + i), { labels }));
    const { jira, handlers, store } = setup();
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: issues.slice(0, 50), isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: issues.slice(50), isLast: true });
    expect(await handlers.saveSnapshot({ payload, context })).toEqual({
      ok: true,
      data: { state: 'refused', reason: 'too-large' },
    });
    expect(store.create).not.toHaveBeenCalled();
  });
});

describe('snapshot access and request counts', () => {
  it('save: exactly 4 Jira requests for one page, then one listing and one create', async () => {
    const { jira, store, handlers } = setup();
    await saved(handlers);
    expect(jiraRequests(jira)).toBe(4);
    expect(jira.permissions).toHaveBeenCalledWith('100');
    expect(jira.project).toHaveBeenCalledWith('100');
    expect(jira.version).toHaveBeenCalledWith('42');
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND fixVersion = 42 ORDER BY key ASC',
      undefined,
    );
    expect(storeCalls(store)).toEqual({ create: 1, read: 0, list: 1, remove: 0 });
    // Access is re-checked before storage is touched.
    expect(vi.mocked(jira.version).mock.invocationCallOrder[0]!).toBeLessThan(
      store.list.mock.invocationCallOrder[0]!,
    );
  });

  it('save: exactly 5 Jira requests when two pages are collected', async () => {
    const { jira, handlers } = setup();
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: [jiraIssue('102')], isLast: true });
    await saved(handlers);
    expect(jiraRequests(jira)).toBe(5);
  });

  it('save: exactly 3 Jira requests and no search or write when refused at 10 snapshots', async () => {
    const { jira, store, handlers } = setup();
    for (let i = 0; i < 10; i++) await saved(handlers);
    clearCounts(jira, store);
    expect(await handlers.saveSnapshot({ payload, context })).toEqual({
      ok: true,
      data: { state: 'refused', reason: 'limit-reached' },
    });
    expect(jiraRequests(jira)).toBe(3);
    expect(jira.search).not.toHaveBeenCalled();
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 1, remove: 0 });
  });

  it('list: exactly 3 Jira requests and one listing', async () => {
    const { jira, store, handlers } = setup();
    await saved(handlers);
    clearCounts(jira, store);
    const result = await handlers.listSnapshots({ payload, context });
    expect(result).toMatchObject({ ok: true, data: { state: 'available', snapshots: [{}] } });
    expect(jiraRequests(jira)).toBe(3);
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 1, remove: 0 });
  });

  it('view: exactly 4 Jira requests, including one ID-only visibility search', async () => {
    const { jira, store, handlers } = setup();
    const summary = await saved(handlers);
    clearCounts(jira, store);
    const result = await handlers.getSnapshot({
      payload: { ...payload, snapshotId: summary.snapshotId },
      context,
    });
    expect(result).toMatchObject({ ok: true, data: { state: 'available' } });
    expect(jiraRequests(jira)).toBe(4);
    expect(jira.searchIds).toHaveBeenCalledWith('project = 100 AND id in (101)', undefined);
    expect(storeCalls(store)).toEqual({ create: 0, read: 1, list: 0, remove: 0 });
  });

  it('view: exactly 3 Jira requests when the snapshot holds no issues', async () => {
    const { jira, store, handlers } = setup();
    vi.mocked(jira.search).mockResolvedValue({ issues: [], isLast: true });
    const summary = await saved(handlers);
    clearCounts(jira, store);
    const result = await handlers.getSnapshot({
      payload: { ...payload, snapshotId: summary.snapshotId },
      context,
    });
    expect(result).toMatchObject({
      ok: true,
      data: { state: 'available', snapshot: { issues: [] } },
    });
    expect(jiraRequests(jira)).toBe(3);
    expect(jira.searchIds).not.toHaveBeenCalled();
  });

  it('delete: exactly 3 Jira requests and one removal', async () => {
    const { jira, store, data, handlers } = setup();
    const summary = await saved(handlers);
    clearCounts(jira, store);
    expect(
      await handlers.deleteSnapshot({
        payload: { ...payload, snapshotId: summary.snapshotId },
        context,
      }),
    ).toEqual({ ok: true, data: { state: 'deleted' } });
    expect(jiraRequests(jira)).toBe(3);
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 1 });
    expect(data.size).toBe(0);
  });

  it.each(['saveSnapshot', 'listSnapshots', 'getSnapshot', 'deleteSnapshot'] as const)(
    '%s re-checks project access as the viewer and touches no storage when denied',
    async (name) => {
      const { jira, store, handlers } = setup();
      vi.mocked(jira.permissions).mockResolvedValue({
        permissions: { BROWSE_PROJECTS: { havePermission: false } },
      });
      const snapshotId = newSnapshotId(NOW, 'a'.repeat(32));
      expect(await handlers[name]({ payload: { ...payload, snapshotId }, context })).toMatchObject({
        ok: false,
        error: { code: 'PERMISSION_DENIED' },
      });
      expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 0 });
    },
  );

  it.each(['saveSnapshot', 'listSnapshots', 'getSnapshot', 'deleteSnapshot'] as const)(
    '%s refuses a release from another project before touching storage',
    async (name) => {
      const { jira, store, handlers } = setup();
      vi.mocked(jira.version).mockResolvedValue({ id: '42', name: 'Other', projectId: 999 });
      const snapshotId = newSnapshotId(NOW, 'a'.repeat(32));
      expect(await handlers[name]({ payload: { ...payload, snapshotId }, context })).toMatchObject({
        ok: false,
        error: { code: 'PERMISSION_DENIED' },
      });
      expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 0 });
    },
  );

  it('takes the project from Forge context, never from the payload, and validates the snapshot ID', async () => {
    const { jira, store, handlers } = setup();
    await handlers.listSnapshots({ payload: { ...payload, projectId: '999' }, context });
    expect(jira.permissions).toHaveBeenCalledWith('100');
    expect(store.list.mock.calls[0]![0]).toBe('snap:v1:p:100:r:version:42:');
    clearCounts(jira, store);
    expect(
      await handlers.getSnapshot({ payload: { ...payload, snapshotId: '../other' }, context }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(jiraRequests(jira)).toBe(0);
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 0 });
  });
});

describe('snapshot visibility on every view', () => {
  it('returns only issues Jira confirms are visible now, counting the rest without content', async () => {
    const { jira, handlers } = setup();
    vi.mocked(jira.search).mockResolvedValue({
      issues: [
        jiraIssue('101', { summary: 'Visible work' }),
        jiraIssue('102', { summary: 'SENTINELHIDDENSUMMARY' }),
        jiraIssue('103', { summary: 'Also visible' }),
      ],
      isLast: true,
    });
    const summary = await saved(handlers);
    // A complete result that omits 102: it is treated as no longer visible.
    vi.mocked(jira.searchIds).mockResolvedValue({
      issues: [{ id: '101' }, { id: '103' }],
      isLast: true,
    });
    const result = await handlers.getSnapshot({
      payload: { ...payload, snapshotId: summary.snapshotId },
      context,
    });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a snapshot');
    expect(result.data.snapshot.issues.map((item) => item.id)).toEqual(['101', '103']);
    expect(result.data.snapshot.hiddenCount).toBe(1);
    expect(jira.searchIds).toHaveBeenCalledWith('project = 100 AND id in (101,102,103)', undefined);
    const text = JSON.stringify(result);
    expect(text).not.toContain('SENTINELHIDDENSUMMARY');
    expect(text).not.toContain('PAY-102');
    expect(text).not.toContain('999');
  });

  it('fails closed with no content when Jira does not confirm a complete visibility result', async () => {
    const { jira, handlers } = setup();
    const summary = await saved(handlers);
    vi.mocked(jira.searchIds).mockResolvedValue({
      issues: [{ id: '101' }],
      isLast: false,
      nextPageToken: 'more',
    });
    const result = await handlers.getSnapshot({
      payload: { ...payload, snapshotId: summary.snapshotId },
      context,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'UPSTREAM_ERROR' } });
    expect(JSON.stringify(result)).not.toContain('PAY-101');
  });
});

describe('snapshot failure states', () => {
  async function storedSnapshot() {
    const ctx = setup();
    const summary = await saved(ctx.handlers);
    const key = snapshotKey('100', version, summary.snapshotId);
    return { ...ctx, summary, key };
  }

  it.each([
    ['not an object', () => 'text'],
    ['an unknown top-level field', (v: StoredSnapshot) => ({ ...v, savedBy: 'someone' })],
    [
      'an assignee added to an issue',
      (v: StoredSnapshot) => ({
        ...v,
        issues: [{ ...v.issues[0], assignee: 'Someone' }],
      }),
    ],
    ['another project', (v: StoredSnapshot) => ({ ...v, projectId: '999' })],
    ['another release', (v: StoredSnapshot) => ({ ...v, release: { ...v.release, id: '43' } })],
    [
      'another release kind',
      (v: StoredSnapshot) => ({ ...v, release: { ...v.release, kind: 'epic' } }),
    ],
    [
      'another snapshot ID',
      (v: StoredSnapshot) => ({ ...v, snapshotId: newSnapshotId(1, 'b'.repeat(32)) }),
    ],
    [
      'a rewritten issue link',
      (v: StoredSnapshot) => ({
        ...v,
        issues: [{ ...v.issues[0], url: 'https://elsewhere.example/browse/PAY-101' }],
      }),
    ],
    [
      'an issue count mismatch',
      (v: StoredSnapshot) => ({ ...v, coverage: { ...v.coverage, issuesSaved: 5 } }),
    ],
    [
      'duplicate issues',
      (v: StoredSnapshot) => ({
        ...v,
        issues: [v.issues[0], v.issues[0]],
        coverage: { ...v.coverage, issuesSaved: 2 },
      }),
    ],
    ['an invalid time', (v: StoredSnapshot) => ({ ...v, savedAt: 'yesterday' })],
  ])(
    'shows a damaged snapshot (%s) as unreadable, without a visibility search',
    async (_name, damage) => {
      const { jira, store, data, key, summary, handlers } = await storedSnapshot();
      data.set(key, { key, value: damage(data.get(key)!.value as StoredSnapshot) });
      clearCounts(jira, store);
      expect(
        await handlers.getSnapshot({
          payload: { ...payload, snapshotId: summary.snapshotId },
          context,
        }),
      ).toEqual({ ok: true, data: { state: 'unreadable' } });
      expect(jira.searchIds).not.toHaveBeenCalled();
      expect(log.mock.calls).toEqual([
        [JSON.stringify({ event: 'snapshot_unreadable', reason: 'damaged' })],
      ]);
      const listed = await handlers.listSnapshots({ payload, context });
      expect(listed).toMatchObject({
        ok: true,
        data: { state: 'available', snapshots: [], unreadable: [summary.snapshotId] },
      });
    },
  );

  it('reports an unknown schema version as unsupported, not as an empty list', async () => {
    const { data, key, summary, handlers } = await storedSnapshot();
    data.set(key, { key, value: { ...(data.get(key)!.value as object), schemaVersion: 2 } });
    expect(
      await handlers.getSnapshot({
        payload: { ...payload, snapshotId: summary.snapshotId },
        context,
      }),
    ).toEqual({ ok: true, data: { state: 'unreadable' } });
    expect(log.mock.calls).toEqual([
      [JSON.stringify({ event: 'snapshot_unreadable', reason: 'unsupported-schema' })],
    ]);
  });

  it.each([
    [
      'its own expiry time',
      (v: StoredSnapshot) => ({ value: { ...v, expiresAt: new Date(NOW - 1).toISOString() } }),
    ],
    [
      'the storage expiry metadata',
      (v: StoredSnapshot) => ({ value: v, expireTime: new Date(NOW).toISOString() }),
    ],
  ])('treats a snapshot past %s as gone, even before storage deletes it', async (_name, expire) => {
    const { jira, data, key, summary, handlers } = await storedSnapshot();
    data.set(key, { key, ...expire(data.get(key)!.value as StoredSnapshot) });
    expect(
      await handlers.getSnapshot({
        payload: { ...payload, snapshotId: summary.snapshotId },
        context,
      }),
    ).toEqual({ ok: true, data: { state: 'not-found' } });
    expect(jira.searchIds).not.toHaveBeenCalled();
    expect(await handlers.listSnapshots({ payload, context })).toMatchObject({
      ok: true,
      data: { snapshots: [], unreadable: [], expiredCount: 1 },
    });
  });

  it('does not count expired snapshots towards the limit of 10', async () => {
    const { data, handlers } = setup();
    for (let i = 0; i < 10; i++) await saved(handlers);
    const [firstKey] = [...data.keys()];
    const first = data.get(firstKey!)!;
    data.set(firstKey!, { ...first, expireTime: new Date(NOW - 1).toISOString() });
    expect(await handlers.saveSnapshot({ payload, context })).toMatchObject({
      ok: true,
      data: { state: 'saved' },
    });
  });

  it('refuses when storage holds more entries than one listing returns', async () => {
    const { store, handlers } = setup();
    store.list.mockResolvedValueOnce({ entries: [], more: true });
    expect(await handlers.saveSnapshot({ payload, context })).toEqual({
      ok: true,
      data: { state: 'refused', reason: 'limit-reached' },
    });
  });

  it('returns not-found for a snapshot that does not exist', async () => {
    const { handlers } = setup();
    expect(
      await handlers.getSnapshot({
        payload: { ...payload, snapshotId: newSnapshotId(NOW, 'c'.repeat(32)) },
        context,
      }),
    ).toEqual({ ok: true, data: { state: 'not-found' } });
  });

  it.each([
    ['unavailable', 'storage-unavailable'],
    ['rate-limited', 'rate-limited'],
  ] as const)(
    'maps a %s store to an explicit %s state for every operation',
    async (reason, state) => {
      const { store, handlers } = setup();
      const failure = new SnapshotStorageError(reason);
      store.list.mockRejectedValue(failure);
      store.read.mockRejectedValue(failure);
      store.remove.mockRejectedValue(failure);
      const snapshotId = newSnapshotId(NOW, 'a'.repeat(32));
      for (const [name, operation] of [
        ['saveSnapshot', 'save'],
        ['listSnapshots', 'list'],
        ['getSnapshot', 'view'],
        ['deleteSnapshot', 'delete'],
      ] as const) {
        log.mockClear();
        expect(await handlers[name]({ payload: { ...payload, snapshotId }, context })).toEqual({
          ok: true,
          data: { state },
        });
        expect(log.mock.calls).toEqual([
          [JSON.stringify({ event: 'snapshot_storage_failed', operation, reason })],
        ]);
      }
    },
  );

  it('reports a failed write explicitly and keeps nothing', async () => {
    const { store, data, handlers } = setup();
    store.create.mockRejectedValue(new SnapshotStorageError('unavailable'));
    expect(await handlers.saveSnapshot({ payload, context })).toEqual({
      ok: true,
      data: { state: 'storage-unavailable' },
    });
    expect(data.size).toBe(0);
  });

  it('lets an unexpected store error surface as a resolver failure, not a storage state', async () => {
    const { store, handlers } = setup();
    store.list.mockRejectedValue(new TypeError('SENTINELBUG'));
    expect(await handlers.listSnapshots({ payload, context })).toEqual({
      ok: false,
      error: { code: 'UPSTREAM_ERROR', message: 'Jira could not be reached. Try again.' },
    });
    expect(log.mock.calls).toEqual([
      [JSON.stringify({ event: 'resolver_failed', code: 'UPSTREAM_ERROR' })],
    ]);
  });

  it('never overwrites: concurrent saves use distinct keys, and a key collision fails explicitly', async () => {
    const { data, handlers } = setup();
    const [a, b] = await Promise.all([
      handlers.saveSnapshot({ payload, context }),
      handlers.saveSnapshot({ payload, context }),
    ]);
    expect(a).toMatchObject({ ok: true, data: { state: 'saved' } });
    expect(b).toMatchObject({ ok: true, data: { state: 'saved' } });
    expect(data.size).toBe(2);

    const same = setup({ random: () => 'd'.repeat(32) });
    const first = await saved(same.handlers);
    const original = JSON.stringify(same.data.get(snapshotKey('100', version, first.snapshotId)));
    expect(await same.handlers.saveSnapshot({ payload, context })).toEqual({
      ok: true,
      data: { state: 'storage-unavailable' },
    });
    expect(JSON.stringify(same.data.get(snapshotKey('100', version, first.snapshotId)))).toBe(
      original,
    );
  });

  it('lists newest first and logs nothing on success', async () => {
    const { handlers } = setup();
    let time = NOW;
    const ordered = setup();
    const service = new ReleaseSnapshotService(
      new JiraReleaseCollector(ordered.jira),
      ordered.store,
      () => (time += 1000),
    );
    const h = createSnapshotHandlers(service);
    await h.saveSnapshot({ payload, context });
    await h.saveSnapshot({ payload, context });
    const result = await h.listSnapshots({ payload, context });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a list');
    const [newest, oldest] = result.data.snapshots;
    expect(newest!.savedAt > oldest!.savedAt).toBe(true);
    expect(await handlers.listSnapshots({ payload, context })).toMatchObject({
      ok: true,
      data: {
        state: 'available',
        snapshots: [],
        unreadable: [],
        expiredCount: 0,
        moreStored: false,
      },
    });
    expect(log).not.toHaveBeenCalled();
  });

  it('parses legacy schema v1 snapshots without linkedBlockers and validates linkedBlockers strictly when present', () => {
    const issues = ['101', '102'].map((id) =>
      normalizeJiraIssue(
        jiraIssue(id, {
          issuelinks:
            id === '101'
              ? [
                  {
                    id: '10',
                    type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
                    inwardIssue: {
                      id: '102',
                      key: 'PAY-102',
                      fields: { summary: 'Blocker summary' },
                    },
                  },
                ]
              : [],
        }),
        new Date(NOW).toISOString(),
      ),
    );
    const snapshotId = newSnapshotId(NOW, 'b'.repeat(32));
    const snapshot = buildSnapshot({
      snapshotId,
      projectId: '100',
      release: { ...version, title: 'Payments 4.2', status: 'Unreleased' },
      savedAt: new Date(NOW),
      collection: {
        issues,
        pagesRetrieved: 1,
        hasMore: false,
        firstCollectedAt: new Date(NOW).toISOString(),
        lastCollectedAt: new Date(NOW).toISOString(),
      },
    });
    expect(snapshot.linkedBlockers?.findings).toHaveLength(1);
    expect(JSON.stringify(snapshot)).not.toContain('Blocker summary');

    const legacyCopy = JSON.parse(JSON.stringify(snapshot)) as Record<string, unknown>;
    delete legacyCopy.linkedBlockers;
    expect(
      parseStoredSnapshot(legacyCopy, { projectId: '100', selection: version, snapshotId }),
    ).toMatchObject({ ok: true });

    const damaged = JSON.parse(JSON.stringify(snapshot)) as {
      linkedBlockers: Record<string, unknown>;
    };
    damaged.linkedBlockers.extraField = 'bad';
    expect(
      parseStoredSnapshot(damaged, { projectId: '100', selection: version, snapshotId }),
    ).toEqual({ ok: false, reason: 'damaged' });
  });
});
