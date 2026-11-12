import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import {
  JiraReleaseCollector,
  MAX_VISIBILITY_REQUESTS,
} from '../../src/backend/collectors/jira.collector';
import type {
  IdSearchPage,
  JiraIssueData,
  JiraReader,
} from '../../src/backend/collectors/jira.types';
import { createSnapshotHandlers } from '../../src/backend/resolvers/snapshot.resolver';
import { ReleaseSnapshotService } from '../../src/backend/storage/snapshotService';
import type { SnapshotStore, StoredEntry } from '../../src/backend/storage/snapshotStore';
import { AppError } from '../../src/backend/utils/errors';
import { issue, makeJira } from '../fixtures/jira';

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const context = { accountId: 'user-1', cloudId: 'cloud-1', extension: { project: { id: '100' } } };
const version = { kind: 'version', id: '42' } as const;
const payload = { release: version };
const INCOMPLETE = 'Jira could not confirm which saved issues you can still see. Try again.';

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  log.mockRestore();
});

const ids = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => String(from + i));
const page = (pageIds: string[], rest: Partial<IdSearchPage> | Record<string, unknown>) =>
  ({ issues: pageIds.map((id) => ({ id })), ...rest }) as IdSearchPage;

/** Scripted ID-only search: each call returns the next scripted page. Bounded by the script. */
function scripted(jira: JiraReader, pages: unknown[]) {
  const queue = [...pages];
  vi.mocked(jira.searchIds).mockImplementation(async () => {
    if (queue.length === 0) throw new Error('Unexpected extra request');
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next as IdSearchPage;
  });
}

const collector = () => {
  const jira = makeJira();
  return { jira, collector: new JiraReleaseCollector(jira) };
};
const JQL = (batch: string[]) => `project = 100 AND id in (${batch.join(',')})`;

describe('visibility search pagination (collector)', () => {
  it('follows a 100-ID batch over 3 pages with the same query and unchanged tokens', async () => {
    const { jira, collector: c } = collector();
    const batch = ids(1000, 100);
    scripted(jira, [
      page(batch.slice(0, 40), { isLast: false, nextPageToken: ' tok A ' }),
      page(batch.slice(40, 80), { isLast: false, nextPageToken: 'tok/B==' }),
      page(batch.slice(80), { isLast: true }),
    ]);
    const visible = await c.visibleIssueIds('100', batch);
    expect(visible.size).toBe(100);
    expect(vi.mocked(jira.searchIds).mock.calls).toEqual([
      [JQL(batch), undefined],
      [JQL(batch), ' tok A '],
      [JQL(batch), 'tok/B=='],
    ]);
  });

  it('treats requested IDs missing from a complete result as not visible, not as an error', async () => {
    const { jira, collector: c } = collector();
    scripted(jira, [
      page(['101'], { isLast: false, nextPageToken: 'p2' }),
      page(['103'], { isLast: true }),
    ]);
    expect([...(await c.visibleIssueIds('100', ['101', '102', '103', '104']))].sort()).toEqual([
      '101',
      '103',
    ]);
  });

  it('counts an ID returned on several pages once', async () => {
    const { jira, collector: c } = collector();
    scripted(jira, [
      page(['101', '102'], { isLast: false, nextPageToken: 'p2' }),
      page(['102', '101', '103'], { isLast: true }),
    ]);
    expect((await c.visibleIssueIds('100', ['101', '102', '103'])).size).toBe(3);
  });

  it('continues past an empty intermediate page that has a valid token', async () => {
    const { jira, collector: c } = collector();
    scripted(jira, [
      page([], { isLast: false, nextPageToken: 'p2' }),
      page(['101'], { isLast: true }),
    ]);
    expect([...(await c.visibleIssueIds('100', ['101']))]).toEqual(['101']);
    expect(jira.searchIds).toHaveBeenCalledTimes(2);
  });

  it(`succeeds when page ${MAX_VISIBILITY_REQUESTS} is terminal`, async () => {
    const { jira, collector: c } = collector();
    const batch = ids(1000, MAX_VISIBILITY_REQUESTS);
    scripted(
      jira,
      batch.map((id, i) =>
        i === batch.length - 1
          ? page([id], { isLast: true })
          : page([id], { isLast: false, nextPageToken: `t${i}` }),
      ),
    );
    expect((await c.visibleIssueIds('100', batch)).size).toBe(MAX_VISIBILITY_REQUESTS);
    expect(jira.searchIds).toHaveBeenCalledTimes(MAX_VISIBILITY_REQUESTS);
  });

  it(`fails without request ${MAX_VISIBILITY_REQUESTS + 1} when page ${MAX_VISIBILITY_REQUESTS} still continues`, async () => {
    const { jira, collector: c } = collector();
    const batch = ids(1000, MAX_VISIBILITY_REQUESTS + 1);
    scripted(
      jira,
      batch.map((id, i) => page([id], { isLast: false, nextPageToken: `t${i}` })),
    );
    await expect(c.visibleIssueIds('100', batch)).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      message: INCOMPLETE,
    });
    expect(jira.searchIds).toHaveBeenCalledTimes(MAX_VISIBILITY_REQUESTS);
  });

  const failures: [string, unknown[]][] = [
    [
      'an immediately repeated token',
      [
        page(['101'], { isLast: false, nextPageToken: 'A' }),
        page(['102'], { isLast: false, nextPageToken: 'A' }),
      ],
    ],
    [
      'a non-adjacent token cycle A → B → A',
      [
        page(['101'], { isLast: false, nextPageToken: 'A' }),
        page(['102'], { isLast: false, nextPageToken: 'B' }),
        page(['103'], { isLast: false, nextPageToken: 'A' }),
      ],
    ],
    ['a continuing page with no token', [page(['101'], { isLast: false })]],
    [
      'a continuing page with a null token',
      [page(['101'], { isLast: false, nextPageToken: null })],
    ],
    [
      'a continuing page with an empty token',
      [page(['101'], { isLast: false, nextPageToken: '' })],
    ],
    [
      'a continuing page with a whitespace-only token',
      [page(['101'], { isLast: false, nextPageToken: '   ' })],
    ],
    [
      'a continuing page with a non-string token',
      [page(['101'], { isLast: false, nextPageToken: 7 })],
    ],
    [
      'a final page that still carries a token',
      [page(['101'], { isLast: true, nextPageToken: 'A' })],
    ],
    ['a final page with a null token', [page(['101'], { isLast: true, nextPageToken: null })]],
    ['a page with no isLast', [page(['101'], {})]],
    ['a page with a non-boolean isLast', [page(['101'], { isLast: 'true' })]],
    ['a page that is not an object', [null]],
    ['a page whose issues is not an array', [{ issues: { id: '101' }, isLast: true }]],
    ['an item without an id', [{ issues: [{ key: 'PAY-101' }], isLast: true }]],
    ['a malformed issue id', [page(['abc'], { isLast: true })]],
    ['an id outside the requested batch', [page(['101', '999'], { isLast: true })]],
    [
      'a foreign id on a later page',
      [page(['101'], { isLast: false, nextPageToken: 'p2' }), page(['999'], { isLast: true })],
    ],
  ];

  it.each(failures)('fails closed on %s', async (_, pages) => {
    const { jira, collector: c } = collector();
    scripted(jira, pages);
    await expect(c.visibleIssueIds('100', ['101', '102', '103'])).rejects.toMatchObject({
      code: 'UPSTREAM_ERROR',
      message: INCOMPLETE,
    });
    expect(vi.mocked(jira.searchIds).mock.calls.length).toBe(pages.length);
  });

  it('keeps the request error when a later page fails', async () => {
    const { jira, collector: c } = collector();
    scripted(jira, [
      page(['101'], { isLast: false, nextPageToken: 'p2' }),
      new AppError('RATE_LIMITED', 'Jira is receiving too many requests. Wait a moment and retry.'),
    ]);
    await expect(c.visibleIssueIds('100', ['101', '102'])).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });
});

/* ------------------------------------------------------------------------------------------- */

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
  return store;
}

const jiraIssue = (id: string, summary = `Summary ${id}`): JiraIssueData => ({
  ...issue,
  id,
  key: `PAY-${id}`,
  fields: { ...issue.fields, summary, labels: [], resolution: null },
});
const issuesFor = (from: number, count: number) =>
  ids(from, count).map((id) => jiraIssue(id, `SENTINEL${id}`));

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

/** Answers each visibility request from the JQL's ID list, split into pages of `pageSize`. A page
 * can be replaced by a scripted failure (an Error to throw, or a bad page) at a given call. */
function pagedVisibility(
  jira: JiraReader,
  pageSize: number,
  options: { failAtCall?: number; failWith?: unknown } = {},
) {
  let call = 0;
  vi.mocked(jira.searchIds).mockImplementation(async (jql: string, token?: string) => {
    call++;
    if (call === options.failAtCall) {
      if (options.failWith instanceof Error) throw options.failWith;
      return options.failWith as IdSearchPage;
    }
    const all = /id in \(([^)]*)\)/.exec(jql)![1]!.split(',');
    const start = token === undefined ? 0 : Number(token.slice(1));
    const slice = all.slice(start, start + pageSize);
    const next = start + pageSize;
    return next < all.length
      ? page(slice, { isLast: false, nextPageToken: `o${next}` })
      : page(slice, { isLast: true });
  });
}

function setup() {
  const jira = makeJira();
  const store = memoryStore();
  let clock = NOW;
  let random = 0;
  const service = new ReleaseSnapshotService(
    new JiraReleaseCollector(jira),
    store,
    () => clock,
    () => (++random).toString(16).padStart(32, '0'),
  );
  const handlers = createSnapshotHandlers(service);
  const save = async (issues: JiraIssueData[], at = NOW) => {
    clock = at;
    vi.mocked(jira.search).mockResolvedValueOnce({ issues, isLast: true });
    const result = await handlers.saveSnapshot({ payload, context });
    if (!result.ok || result.data.state !== 'saved') throw new Error('Expected a saved snapshot');
    return result.data.snapshot.snapshotId;
  };
  const reset = () => {
    for (const name of JIRA_METHODS) vi.mocked(jira[name]).mockClear();
    vi.mocked(jira.searchIds).mockReset();
  };
  return { jira, handlers, save, reset };
}

describe('visibility pagination through the resolvers', () => {
  it('view: a 100-issue snapshot whose visibility search takes 3 pages opens fully', async () => {
    const { jira, handlers, save, reset } = setup();
    const snapshotId = await save(issuesFor(1000, 100));
    reset();
    pagedVisibility(jira, 40);
    const result = await handlers.getSnapshot({ payload: { ...payload, snapshotId }, context });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a snapshot');
    expect(result.data.snapshot.issues).toHaveLength(100);
    expect(result.data.snapshot.hiddenCount).toBe(0);
    expect(jira.searchIds).toHaveBeenCalledTimes(3);
    expect(jiraRequests(jira)).toBe(6);
  });

  it('view: returns no saved content when a later visibility page fails', async () => {
    const { jira, handlers, save, reset } = setup();
    const snapshotId = await save(issuesFor(1000, 100));
    reset();
    pagedVisibility(jira, 40, { failAtCall: 3, failWith: page([], { isLast: false }) });
    const result = await handlers.getSnapshot({ payload: { ...payload, snapshotId }, context });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'UPSTREAM_ERROR', message: INCOMPLETE },
    });
    expect(JSON.stringify(result)).not.toContain('SENTINEL');
    expect(JSON.stringify(result)).not.toContain('PAY-10');
  });

  it('compare with current: a multi-page visibility search over the missing saved issues', async () => {
    const { jira, handlers, save, reset } = setup();
    const snapshotId = await save(issuesFor(1000, 100));
    reset();
    // Current release holds only the first 40 saved issues: 60 are missing and must be checked.
    vi.mocked(jira.search).mockResolvedValueOnce({ issues: issuesFor(1000, 40), isLast: true });
    pagedVisibility(jira, 25);
    const result = await handlers.compareSnapshot({ payload: { ...payload, snapshotId }, context });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a comparison');
    expect(jira.searchIds).toHaveBeenCalledTimes(3);
    expect(result.data.comparison.removed).toHaveLength(60);
    expect(result.data.comparison.unchangedCount).toBe(40);
    expect(result.data.comparison.hiddenCount).toBe(0);
    // 3 access checks + 1 issue page + 3 visibility pages.
    expect(jiraRequests(jira)).toBe(7);
  });

  it('compare with current: no saved content when a later visibility page fails', async () => {
    const { jira, handlers, save, reset } = setup();
    const snapshotId = await save(issuesFor(1000, 100));
    reset();
    vi.mocked(jira.search).mockResolvedValueOnce({ issues: [], isLast: true });
    pagedVisibility(jira, 25, {
      failAtCall: 2,
      failWith: new AppError(
        'UPSTREAM_ERROR',
        'Jira could not return this release. Try refreshing.',
      ),
    });
    const result = await handlers.compareSnapshot({ payload: { ...payload, snapshotId }, context });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SENTINEL');
    expect(JSON.stringify(result)).not.toContain('PAY-10');
  });

  it('snapshot to snapshot: more than 100 combined IDs, each batch paged', async () => {
    const { jira, handlers, save, reset } = setup();
    const earlier = await save(issuesFor(1000, 100), NOW - DAY);
    const later = await save(issuesFor(1050, 100), NOW);
    reset();
    pagedVisibility(jira, 60);
    const result = await handlers.compareSnapshots({
      payload: { ...payload, snapshotId: later, otherSnapshotId: earlier },
      context,
    });
    if (!result.ok || result.data.state !== 'available') throw new Error('Expected a comparison');
    // 150 combined IDs: batch 1 (100) takes 2 pages, batch 2 (50) takes 1.
    expect(vi.mocked(jira.searchIds).mock.calls.map(([, token]) => token)).toEqual([
      undefined,
      'o60',
      undefined,
    ]);
    expect(jiraRequests(jira)).toBe(6);
    expect(result.data.comparison.added).toHaveLength(50);
    expect(result.data.comparison.removed).toHaveLength(50);
    expect(result.data.comparison.unchangedCount).toBe(50);
  });

  it('snapshot to snapshot: no saved content when the second batch fails after the first succeeds', async () => {
    const { jira, handlers, save, reset } = setup();
    const earlier = await save(issuesFor(1000, 100), NOW - DAY);
    const later = await save(issuesFor(1050, 100), NOW);
    reset();
    pagedVisibility(jira, 60, {
      failAtCall: 3,
      failWith: page(['1100'], { isLast: false, nextPageToken: null }),
    });
    const result = await handlers.compareSnapshots({
      payload: { ...payload, snapshotId: later, otherSnapshotId: earlier },
      context,
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'UPSTREAM_ERROR', message: INCOMPLETE },
    });
    expect(jira.searchIds).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(result)).not.toContain('SENTINEL');
    expect(JSON.stringify(result)).not.toContain('PAY-1');
  });
});
