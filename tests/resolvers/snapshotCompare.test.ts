import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import type { JiraIssueData, JiraReader } from '../../src/backend/collectors/jira.types';
import { createSnapshotHandlers } from '../../src/backend/resolvers/snapshot.resolver';
import { newSnapshotId, snapshotKey } from '../../src/backend/storage/releaseSnapshot';
import { ReleaseSnapshotService } from '../../src/backend/storage/snapshotService';
import {
  SnapshotStorageError,
  type SnapshotStore,
  type StoredEntry,
} from '../../src/backend/storage/snapshotStore';
import type { SnapshotComparison } from '../../src/shared/types/snapshot';
import { issue, makeJira } from '../fixtures/jira';

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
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

/** Saves a snapshot of `savedIssues`, then resets every count so only the compare is measured. */
async function savedSnapshot(savedIssues: JiraIssueData[]) {
  const jira = makeJira();
  const { store, data } = memoryStore();
  const service = new ReleaseSnapshotService(
    new JiraReleaseCollector(jira),
    store,
    () => NOW,
    () => 'a'.repeat(32),
  );
  const handlers = createSnapshotHandlers(service);
  vi.mocked(jira.search).mockResolvedValueOnce({ issues: savedIssues, isLast: true });
  const result = await handlers.saveSnapshot({ payload, context });
  if (!result.ok || result.data.state !== 'saved') throw new Error('Expected a saved snapshot');
  for (const name of JIRA_METHODS) vi.mocked(jira[name]).mockClear();
  for (const fn of Object.values(store)) fn.mockClear();
  const snapshotId = result.data.snapshot.snapshotId;
  const compare = () => handlers.compareSnapshot({ payload: { ...payload, snapshotId }, context });
  return { jira, store, data, snapshotId, compare };
}

async function comparison(compare: () => Promise<unknown>): Promise<SnapshotComparison> {
  const result = (await compare()) as {
    ok: boolean;
    data?: { state: string; comparison?: SnapshotComparison };
  };
  if (!result.ok || result.data?.state !== 'available' || !result.data.comparison)
    throw new Error(`Expected a comparison, got ${JSON.stringify(result)}`);
  return result.data.comparison;
}

const IDENTITY_FIELDS = new Set(['id', 'key', 'issueId', 'issueKey', 'objectKey']);

/** Collects every string value held under an issue-identity field anywhere in `value`. */
function identityValues(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) identityValues(item, found);
  } else if (value && typeof value === 'object') {
    for (const [name, child] of Object.entries(value)) {
      if (IDENTITY_FIELDS.has(name) && typeof child === 'string') found.push(child);
      else identityValues(child, found);
    }
  }
  return found;
}

const storeCalls = (store: ReturnType<typeof memoryStore>['store']) => ({
  create: store.create.mock.calls.length,
  read: store.read.mock.calls.length,
  list: store.list.mock.calls.length,
  remove: store.remove.mock.calls.length,
});

describe('snapshot comparison: requests', () => {
  it('4 Jira requests when one current page holds every saved issue, and one storage read', async () => {
    const { jira, store, compare } = await savedSnapshot([jiraIssue('101')]);
    vi.mocked(jira.search).mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: true });
    const result = await comparison(compare);
    expect(result.unchangedCount).toBe(1);
    expect(jiraRequests(jira)).toBe(4);
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND fixVersion = 42 ORDER BY key ASC',
      undefined,
    );
    expect(jira.searchIds).not.toHaveBeenCalled();
    expect(storeCalls(store)).toEqual({ create: 0, read: 1, list: 0, remove: 0 });
    // Access is re-checked before storage is read, and storage is read before Jira is searched.
    expect(vi.mocked(jira.version).mock.invocationCallOrder[0]!).toBeLessThan(
      store.read.mock.invocationCallOrder[0]!,
    );
    expect(store.read.mock.invocationCallOrder[0]!).toBeLessThan(
      vi.mocked(jira.search).mock.invocationCallOrder[0]!,
    );
  });

  it('5 Jira requests when a saved issue is missing: one ID-only search for the missing issue only', async () => {
    const { jira, compare } = await savedSnapshot([jiraIssue('101'), jiraIssue('102')]);
    vi.mocked(jira.search).mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: true });
    vi.mocked(jira.searchIds).mockResolvedValueOnce({ issues: [{ id: '102' }], isLast: true });
    const result = await comparison(compare);
    expect(result.removed.map((i) => i.id)).toEqual(['102']);
    expect(jiraRequests(jira)).toBe(5);
    expect(jira.searchIds).toHaveBeenCalledWith('project = 100 AND id in (102)', undefined);
  });

  it('5 Jira requests when two current pages hold every saved issue', async () => {
    const { jira, compare } = await savedSnapshot([jiraIssue('101'), jiraIssue('102')]);
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: [jiraIssue('102')], isLast: true });
    const result = await comparison(compare);
    expect(result.current).toMatchObject({ pagesRetrieved: 2, partial: false });
    expect(jiraRequests(jira)).toBe(5);
  });

  it('6 Jira requests on the partial path: two pages, more remaining, plus one ID-only search', async () => {
    const { jira, compare } = await savedSnapshot([jiraIssue('101'), jiraIssue('103')]);
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: [jiraIssue('102')], isLast: false, nextPageToken: 'p3' });
    vi.mocked(jira.searchIds).mockResolvedValueOnce({ issues: [{ id: '103' }], isLast: true });
    const result = await comparison(compare);
    expect(jiraRequests(jira)).toBe(6);
    expect(jira.search).toHaveBeenCalledTimes(2);
    expect(result.current.partial).toBe(true);
  });

  it('3 Jira requests and no storage read when project access is denied', async () => {
    const { jira, store, compare } = await savedSnapshot([jiraIssue('101')]);
    vi.mocked(jira.permissions).mockResolvedValue({
      permissions: { BROWSE_PROJECTS: { havePermission: false } },
    });
    expect(await compare()).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(storeCalls(store)).toEqual({ create: 0, read: 0, list: 0, remove: 0 });
    expect(jira.search).not.toHaveBeenCalled();
  });

  it('takes the project from Forge context and validates the snapshot ID before any request', async () => {
    const { jira, store, snapshotId, data } = await savedSnapshot([jiraIssue('101')]);
    const handlers = createSnapshotHandlers(
      new ReleaseSnapshotService(new JiraReleaseCollector(jira), store, () => NOW),
    );
    expect(
      await handlers.compareSnapshot({ payload: { ...payload, snapshotId: '../x' }, context }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(jiraRequests(jira)).toBe(0);
    vi.mocked(jira.search).mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: true });
    await handlers.compareSnapshot({
      payload: { ...payload, snapshotId, projectId: '999' },
      context,
    });
    expect(jira.permissions).toHaveBeenCalledWith('100');
    expect(store.read).toHaveBeenCalledWith(snapshotKey('100', version, snapshotId));
    expect(data.size).toBe(1);
  });
});

describe('snapshot comparison: coverage and visibility', () => {
  it('suppresses "no longer in this release" on the partial path and counts the missing issue', async () => {
    const { jira, compare } = await savedSnapshot([jiraIssue('101'), jiraIssue('103')]);
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: false, nextPageToken: 'p2' })
      .mockResolvedValueOnce({ issues: [jiraIssue('102')], isLast: false, nextPageToken: 'p3' });
    vi.mocked(jira.searchIds).mockResolvedValueOnce({ issues: [{ id: '103' }], isLast: true });
    const result = await comparison(compare);
    expect(result.removedSuppressed).toBe(true);
    expect(result.removed).toEqual([]);
    expect(result.notFoundInLoadedCount).toBe(1);
    expect(result.added.map((i) => i.id)).toEqual(['102']);
  });

  it('fails closed with no content when the visibility check is not confirmed complete', async () => {
    const { jira, compare } = await savedSnapshot([
      jiraIssue('101'),
      jiraIssue('102', { summary: 'SENTINELSAVEDSUMMARY' }),
    ]);
    vi.mocked(jira.search).mockResolvedValueOnce({
      issues: [jiraIssue('101', { summary: 'SENTINELCURRENTSUMMARY' })],
      isLast: true,
    });
    vi.mocked(jira.searchIds).mockResolvedValueOnce({
      issues: [{ id: '102' }],
      isLast: false,
      nextPageToken: 'more',
    });
    const result = await compare();
    expect(result).toMatchObject({ ok: false, error: { code: 'UPSTREAM_ERROR' } });
    const text = JSON.stringify(result);
    expect(text).not.toContain('SENTINEL');
    expect(text).not.toContain('PAY-10');
  });

  // The current-side collection is stamped with the real clock, so the hidden-issue assertions must
  // not depend on numeric substrings. The pinned times cover the old `.999` flake and a millisecond
  // value equal to the hidden issue's ID (`102`).
  it.each(['2026-12-08T09:59:59.999Z', '2026-12-08T09:59:59.102Z'])(
    'counts saved issues the viewer can no longer see, without returning any of their content (clock %s)',
    async (clock) => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(clock));
      try {
        const { jira, compare } = await savedSnapshot([
          jiraIssue('101'),
          jiraIssue('102', { summary: 'SENTINELHIDDENSUMMARY', labels: ['release-blocker'] }),
        ]);
        // The visible issue changed, so the comparison carries its identity fields; this keeps the
        // hidden-identity check below from passing vacuously.
        vi.mocked(jira.search).mockResolvedValueOnce({
          issues: [jiraIssue('101', { summary: 'Visible summary updated' })],
          isLast: true,
        });
        // A complete, empty result: the missing saved issue is no longer visible.
        vi.mocked(jira.searchIds).mockResolvedValueOnce({ issues: [], isLast: true });
        const result = await comparison(compare);
        expect(result.hiddenCount).toBe(1);
        expect(result.removed).toEqual([]);
        expect(result.changed).toHaveLength(1);
        const text = JSON.stringify(result);
        expect(text).not.toContain('SENTINELHIDDENSUMMARY');
        expect(text).not.toContain('PAY-102');
        expect(text).not.toContain('release-blocker');
        // The hidden issue's stable identity must not appear in any identity field.
        const identities = identityValues(result);
        expect(identities).toContain('101');
        expect(identities).toContain('PAY-101');
        expect(identities).not.toContain('102');
        expect(identities).not.toContain('PAY-102');
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('returns no assignee, account ID, email, description or comment from the current side', async () => {
    const { jira, compare } = await savedSnapshot([]);
    vi.mocked(jira.search).mockResolvedValueOnce({
      issues: [
        jiraIssue('101', {
          assignee: {
            accountId: 'SENTINELACCOUNT',
            displayName: 'SENTINELASSIGNEE',
            emailAddress: 'sentinel@example.com',
          },
          reporter: { accountId: 'SENTINELACCOUNT2', displayName: 'SENTINELREPORTER' },
        }),
      ],
      isLast: true,
    });
    const result = await comparison(compare);
    expect(result.added.map((i) => i.id)).toEqual(['101']);
    const text = JSON.stringify(result);
    expect(text.toLowerCase()).not.toContain('sentinel');
    expect(text).not.toContain('assignee');
    expect(text).not.toContain('accountId');
    expect(text).not.toContain('@');
    expect(Object.keys(result.added[0]!).sort()).toEqual(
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
  });

  it('reports field changes and blocker changes from a fresh collection, never storing anything', async () => {
    const { jira, store, data, compare } = await savedSnapshot([
      jiraIssue('101', { summary: 'Old summary' }),
      jiraIssue('102', { labels: ['release-blocker'] }),
    ]);
    const before = JSON.stringify([...data.values()]);
    vi.mocked(jira.search).mockResolvedValueOnce({
      issues: [
        jiraIssue('101', { summary: 'New summary', labels: ['release-blocker'] }),
        jiraIssue('102', { labels: ['release-blocker'], resolution: { id: '1', name: 'Done' } }),
      ],
      isLast: true,
    });
    const result = await comparison(compare);
    expect(result.changed.map(({ issue: i, changes }) => [i.key, changes])).toEqual([
      [
        'PAY-101',
        [
          { field: 'summary', before: 'Old summary', after: 'New summary' },
          { field: 'labels', before: 'No labels', after: 'release-blocker' },
        ],
      ],
      ['PAY-102', [{ field: 'resolution', before: 'Unresolved', after: 'Done' }]],
    ]);
    expect(result.blockers).toEqual({
      newKeys: ['PAY-101'],
      clearedKeys: ['PAY-102'],
      unchangedKeys: [],
      leftReleaseKeys: [],
    });
    expect(result.savedAt).toBe(new Date(NOW).toISOString());
    expect(store.create).not.toHaveBeenCalled();
    expect(store.remove).not.toHaveBeenCalled();
    expect(JSON.stringify([...data.values()])).toBe(before);
    expect(log).not.toHaveBeenCalled();
  });
});

describe('snapshot comparison: failure states', () => {
  it('reports a storage read failure explicitly, logs a closed code, and does not search Jira', async () => {
    const { jira, store, compare } = await savedSnapshot([jiraIssue('101')]);
    store.read.mockRejectedValueOnce(new SnapshotStorageError('unavailable'));
    expect(await compare()).toEqual({ ok: true, data: { state: 'storage-unavailable' } });
    store.read.mockRejectedValueOnce(new SnapshotStorageError('rate-limited'));
    expect(await compare()).toEqual({ ok: true, data: { state: 'rate-limited' } });
    expect(jira.search).not.toHaveBeenCalled();
    expect(log.mock.calls.map((call) => call[0])).toEqual([
      JSON.stringify({
        event: 'snapshot_storage_failed',
        operation: 'compare',
        reason: 'unavailable',
      }),
      JSON.stringify({
        event: 'snapshot_storage_failed',
        operation: 'compare',
        reason: 'rate-limited',
      }),
    ]);
  });

  it('returns not-found for a missing snapshot without searching Jira', async () => {
    const { jira, data, compare } = await savedSnapshot([jiraIssue('101')]);
    data.clear();
    expect(await compare()).toEqual({ ok: true, data: { state: 'not-found' } });
    expect(jira.search).not.toHaveBeenCalled();
  });

  it('reports a damaged snapshot as unreadable without searching Jira', async () => {
    const { jira, data, snapshotId, compare } = await savedSnapshot([jiraIssue('101')]);
    const key = snapshotKey('100', version, snapshotId);
    data.set(key, { key, value: { schemaVersion: 1, damaged: true } });
    expect(await compare()).toEqual({ ok: true, data: { state: 'unreadable' } });
    expect(jira.search).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      JSON.stringify({ event: 'snapshot_unreadable', reason: 'damaged' }),
    );
  });

  it('returns a request-level error, and no partial comparison, when current collection fails', async () => {
    const { jira, compare } = await savedSnapshot([
      jiraIssue('101', { summary: 'SENTINELSAVEDSUMMARY' }),
    ]);
    vi.mocked(jira.search)
      .mockResolvedValueOnce({ issues: [jiraIssue('101')], isLast: false, nextPageToken: 'p2' })
      .mockRejectedValueOnce(new Error('network down'));
    const result = await compare();
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SENTINEL');
    expect(JSON.stringify(result)).not.toContain('network down');
  });

  it('returns not-found for an unknown snapshot ID and never reads another release key', async () => {
    const { jira, store } = await savedSnapshot([jiraIssue('101')]);
    const service = new ReleaseSnapshotService(new JiraReleaseCollector(jira), store, () => NOW);
    const unknown = newSnapshotId(NOW, 'b'.repeat(32));
    expect(await service.compare('100', version, unknown)).toEqual({ state: 'not-found' });
    expect(store.read).toHaveBeenCalledWith(snapshotKey('100', version, unknown));
    expect(jira.search).not.toHaveBeenCalled();
  });

  it('tracks linked-blocker additions, cleared links, external targets, and legacy unavailable disclosures', async () => {
    const blockedLink = {
      id: '11',
      type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { id: '114', key: 'PAY-114' },
    };
    const reciprocalOutward = {
      id: '11',
      type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      outwardIssue: { id: '113', key: 'PAY-113' },
    };
    const externalLink = {
      id: '12',
      type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { id: '117', key: 'PAY-117' },
    };

    const { jira, compare } = await savedSnapshot([
      jiraIssue('113', { issuelinks: [blockedLink, externalLink] }),
      jiraIssue('114', { issuelinks: [reciprocalOutward] }),
    ]);

    vi.mocked(jira.search).mockResolvedValueOnce({
      issues: [
        jiraIssue('113', { issuelinks: [blockedLink, externalLink] }),
        jiraIssue('114', {
          issuelinks: [reciprocalOutward],
          resolution: { id: '1', name: 'Done' },
        }),
        jiraIssue('115', {
          issuelinks: [
            {
              id: '13',
              type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
              inwardIssue: { id: '116', key: 'PAY-116' },
            },
          ],
        }),
        jiraIssue('116', { issuelinks: [] }),
      ],
      isLast: true,
    });

    const result = await comparison(compare);
    expect(result.linkedBlockers).toEqual({
      added: [
        {
          pairId: '115:116',
          issueKey: 'PAY-115',
          blockerIssueKey: 'PAY-116',
          label: 'PAY-116 blocks PAY-115',
        },
      ],
      cleared: [
        {
          pairId: '113:114',
          issueKey: 'PAY-113',
          blockerIssueKey: 'PAY-114',
          label: 'PAY-114 blocks PAY-113',
        },
      ],
      unchanged: [],
      leftRelease: [],
      notEvaluated: [
        {
          issueId: '113',
          issueKey: 'PAY-113',
          targetIssueId: '117',
          targetIssueKey: 'PAY-117',
          scope: 'PAY-113 -> PAY-117',
          reason: 'Linked blocker PAY-117 is outside the collected release context.',
        },
      ],
      unavailableEvidence: [],
    });

    // Legacy snapshot without stored linkedBlockers discloses unavailability instead of false additions.
    const legacySetup = await savedSnapshot([jiraIssue('113'), jiraIssue('114')]);
    const legacyKey = snapshotKey('100', version, legacySetup.snapshotId);
    const entry = legacySetup.data.get(legacyKey)!;
    delete (entry.value as Record<string, unknown>).linkedBlockers;
    vi.mocked(legacySetup.jira.search).mockResolvedValueOnce({
      issues: [
        jiraIssue('113', { issuelinks: [blockedLink] }),
        jiraIssue('114', { issuelinks: [reciprocalOutward] }),
      ],
      isLast: true,
    });
    const legacyResult = await comparison(legacySetup.compare);
    expect(legacyResult.linkedBlockers?.added).toEqual([]);
    expect(legacyResult.linkedBlockers?.unavailableEvidence[0]).toContain(
      'does not contain linked-blocker evidence',
    );
  });
});
