import { describe, expect, it, vi } from 'vitest';
import {
  ConfluenceCollector,
  metadataCursor,
} from '../../src/backend/collectors/confluence.collector';
import { makeConfluence, pageData, reference, reply, confluenceTime } from '../fixtures/confluence';
import { document } from '../fixtures/descriptions';

const origin = 'https://contextguard-dev.atlassian.net';
const run = (reader = makeConfluence()) =>
  new ConfluenceCollector(reader).collect(reference, origin, 'cloud-1');

describe('bounded selected-page collection', () => {
  it('retains provenance, page ID, times, owner null and unverified classification without inferring decisions', async () => {
    const reader = makeConfluence(),
      result = await run(reader);
    expect(result).toMatchObject({
      pageId: '123',
      reference,
      page: {
        state: 'available',
        data: {
          title: { state: 'available', value: pageData.title },
          version: { state: 'available', value: 3 },
          ownerId: { state: 'available', value: null },
          content: { state: 'available', text: 'Fixture page text' },
          classification: 'unverified',
        },
        evidence: {
          source: 'confluence',
          pageId: '123',
          endpoint: 'page',
          collectedAt: confluenceTime,
        },
      },
      labels: { state: 'available', items: [], coverage: { pagesRetrieved: 1, hasMore: false } },
      versions: { state: 'available', items: [], coverage: { pagesRetrieved: 1, hasMore: false } },
    });
    expect(reader.read).toHaveBeenCalledTimes(3);
    expect(result).not.toHaveProperty('score');
    expect(result).not.toHaveProperty('approval');
  });
  it.each([undefined, null, {}, { results: null }, { results: 'bad' }])(
    'does not turn missing/malformed metadata into an empty list (%j)',
    async (value) => {
      const reader = makeConfluence();
      vi.mocked(reader.read).mockImplementation(async (kind) =>
        reply(kind === 'page' ? pageData : value),
      );
      const result = await run(reader);
      expect(result.labels.state).toBe('unavailable');
      expect(result.labels).not.toHaveProperty('items');
      expect(result.versions.state).toBe('unavailable');
      expect(result.page.state).toBe('available');
    },
  );
  it('collects known nonempty metadata, preserving unavailable dates without inventing values', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page'
          ? {
              ...pageData,
              ownerId: 'fixture-account',
              version: { number: 3, createdAt: '2026-11-07T23:30:00-05:00' },
            }
          : {
              results:
                kind === 'labels'
                  ? [{ name: 'context' }]
                  : [
                      { number: 3, createdAt: confluenceTime },
                      { number: 2, createdAt: '2026-02-30T00:00:00Z' },
                    ],
              _links: {},
            },
      ),
    );
    const result = await run(reader);
    expect(result.page).toMatchObject({
      state: 'available',
      data: {
        ownerId: { state: 'available', value: 'fixture-account' },
        modifiedAt: { state: 'available', value: '2026-11-07T23:30:00-05:00' },
      },
    });
    expect(result.labels).toMatchObject({ state: 'available', items: ['context'] });
    expect(result.versions).toMatchObject({
      state: 'available',
      items: [
        { number: 3, createdAt: { state: 'available' } },
        { number: 2, createdAt: { state: 'unavailable', reason: 'malformed' } },
      ],
    });
  });
  it.each([
    { results: [], _links: null },
    { results: [], _links: { next: '' } },
  ])('keeps malformed pagination separate from known complete empty metadata', async (raw) => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(kind === 'page' ? pageData : raw),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'partial',
      items: [],
      reasons: ['invalid-pagination'],
      coverage: { hasMore: null },
    });
  });
  it('does not interpret malformed Link headers as proof of no more entries', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(kind === 'page' ? pageData : { results: [] }, confluenceTime, 'malformed header'),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'partial',
      coverage: { hasMore: null },
      reasons: ['invalid-pagination'],
    });
  });
  it('rejects ambiguous duplicate next relations rather than selecting one', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page' ? pageData : { results: [] },
        confluenceTime,
        '</api/v2/pages/123/labels?cursor=a>; rel="next", </api/v2/pages/123/labels?cursor=b>; rel="next"',
      ),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'partial',
      coverage: { hasMore: null },
      reasons: ['invalid-pagination'],
    });
    expect(reader.read).toHaveBeenCalledTimes(3);
  });
  it('marks malformed items, duplicate entries and unknown pagination as partial, including partial empty results', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page'
          ? pageData
          : kind === 'labels'
            ? { results: [{ name: 'known' }, { name: 'known' }, {}], _links: {} }
            : { results: [{}] },
      ),
    );
    const result = await run(reader);
    expect(result.labels).toMatchObject({
      state: 'partial',
      items: ['known'],
      reasons: ['duplicate-entry', 'malformed-item'],
    });
    expect(result.versions).toMatchObject({
      state: 'partial',
      items: [],
      reasons: ['malformed-item', 'pagination-unavailable'],
      coverage: { hasMore: null },
    });
  });
  it('does not treat blank labels, titles or owner IDs as known metadata', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page'
          ? { ...pageData, title: '  ', ownerId: ' ' }
          : { results: kind === 'labels' ? [{ name: ' ' }] : [], _links: {} },
      ),
    );
    const result = await run(reader);
    expect(result.page).toMatchObject({
      state: 'available',
      data: {
        title: { state: 'unavailable', reason: 'malformed' },
        ownerId: { state: 'unavailable', reason: 'malformed' },
      },
    });
    expect(result.labels).toMatchObject({
      state: 'partial',
      items: [],
      reasons: ['malformed-item'],
    });
  });
  it('bounds both metadata routes to two pages and their requested item counts, deduplicating returned entries', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind, _id, cursor) =>
      reply(
        kind === 'page'
          ? pageData
          : {
              results:
                kind === 'labels'
                  ? [{ name: 'same' }, { name: cursor ? 'second' : 'first' }]
                  : [{ number: cursor ? 2 : 1, createdAt: confluenceTime }],
              _links: {
                next: `/wiki/api/v2/pages/123/${kind}?cursor=${cursor ? 'third' : 'second'}`,
              },
            },
      ),
    );
    const result = await run(reader);
    expect(reader.read).toHaveBeenCalledTimes(5);
    expect(result.labels).toMatchObject({
      state: 'partial',
      items: ['same', 'first', 'second'],
      coverage: { pagesRetrieved: 2, hasMore: true },
      reasons: expect.arrayContaining(['page-limit']),
    });
    expect(result.versions).toMatchObject({
      state: 'partial',
      items: [{ number: 1 }, { number: 2 }],
      coverage: { pagesRetrieved: 2, hasMore: true },
      reasons: ['page-limit'],
    });
    expect(vi.mocked(reader.read).mock.calls.some((c) => c[2] === 'third')).toBe(false);
  });
  it('exposes oversized response arrays as partial instead of silently dropping excess items', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page'
          ? pageData
          : {
              results: Array.from({ length: 101 }, (_, i) =>
                kind === 'labels' ? { name: `label-${i}` } : { number: i + 1 },
              ),
              _links: {},
            },
      ),
    );
    const result = await run(reader);
    expect(result.labels).toMatchObject({
      state: 'partial',
      items: expect.any(Array),
      reasons: ['item-limit'],
    });
    if ('items' in result.labels) expect(result.labels.items).toHaveLength(50);
    if ('items' in result.versions) expect(result.versions.items).toHaveLength(20);
  });
  it.each([
    'https://elsewhere.atlassian.net/wiki/api/v2/pages/123/labels?cursor=x',
    '/wiki/api/v2/pages/999/labels?cursor=x',
    '/wiki/api/v2/pages/123/versions?cursor=x',
    '/wiki/api/v2/pages/123/labels?cursor=x&cursor=y',
    '/wiki/api/v2/pages/123/labels?cursor=x&limit=999',
    '/wiki/api/v2/pages/123/labels?cursor=x&extra=y',
  ])('does not follow an unsafe continuation (%s)', async (next) => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page' ? pageData : { results: [], _links: kind === 'labels' ? { next } : {} },
      ),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'partial',
      reasons: ['invalid-pagination'],
      coverage: { hasMore: true },
    });
    expect(reader.read).toHaveBeenCalledTimes(3);
  });
  it('accepts fixed-path API-relative and same-origin header continuations without forwarding their URL', async () => {
    expect(
      metadataCursor('/api/v2/pages/123/labels?cursor=a%26b&limit=50', origin, '123', 'labels'),
    ).toBe('a&b');
    expect(
      metadataCursor(
        `${origin}/wiki/api/v2/pages/123/versions?cursor=x`,
        origin,
        '123',
        'versions',
      ),
    ).toBe('x');
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind, _id, cursor) =>
      reply(
        kind === 'page' ? pageData : { results: [] },
        confluenceTime,
        kind === 'labels' && !cursor
          ? '</api/v2/pages/123/labels?cursor=next>; rel="next"'
          : '<prev>; rel="prev"',
      ),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'available',
      coverage: { pagesRetrieved: 2, hasMore: false },
    });
    expect(reader.read).toHaveBeenCalledWith('labels', '123', 'next');
  });
  it('reports immediate cursor cycles without another request', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind) =>
      reply(
        kind === 'page'
          ? pageData
          : {
              results: [],
              _links:
                kind === 'labels' ? { next: '/wiki/api/v2/pages/123/labels?cursor=repeat' } : {},
            },
      ),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'partial',
      reasons: ['cursor-cycle'],
    });
    expect(reader.read).toHaveBeenCalledTimes(4);
  });
  it('preserves successfully read metadata with its real time when continuation fails', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockImplementation(async (kind, _id, cursor) =>
      cursor
        ? { state: 'denied', reason: 'access-denied', attemptedAt: '2026-11-07T13:00:00Z' }
        : reply(
            kind === 'page'
              ? pageData
              : {
                  results: kind === 'labels' ? [{ name: 'observed' }] : [],
                  _links:
                    kind === 'labels' ? { next: '/wiki/api/v2/pages/123/labels?cursor=next' } : {},
                },
          ),
    );
    expect((await run(reader)).labels).toMatchObject({
      state: 'partial',
      items: ['observed'],
      evidence: [{ collectedAt: confluenceTime }],
      reasons: ['continuation-failed'],
      continuationFailure: { state: 'denied', attemptedAt: '2026-11-07T13:00:00Z' },
    });
  });
  it.each(['unavailable', 'denied', 'failed'] as const)(
    'keeps a %s page result separate from not-requested metadata',
    async (state) => {
      const reader = makeConfluence();
      vi.mocked(reader.read).mockResolvedValue({
        state,
        reason: state === 'denied' ? 'access-denied' : 'upstream-error',
        attemptedAt: confluenceTime,
      });
      expect(await run(reader)).toMatchObject({
        page: { state },
        labels: { state: 'not-requested' },
        versions: { state: 'not-requested' },
      });
      expect(reader.read).toHaveBeenCalledTimes(1);
    },
  );
  it('reports a known missing connection without requesting page or metadata; unknown does not imply missing', async () => {
    const reader = makeConfluence();
    const missing = await new ConfluenceCollector(reader, () => 'not-connected').collect(
      reference,
      origin,
      'cloud-1',
    );
    expect(missing.page).toMatchObject({ state: 'unavailable', reason: 'not-connected' });
    expect(reader.read).not.toHaveBeenCalled();
    expect((await run(reader)).page.state).toBe('available');
  });
  it.each([null, {}, { ...pageData, id: '999' }])(
    'rejects malformed or mismatched page roots (%j)',
    async (data) => {
      const reader = makeConfluence();
      vi.mocked(reader.read).mockResolvedValue(reply(data));
      expect((await run(reader)).page).toMatchObject({ state: 'unavailable', reason: 'malformed' });
      expect(reader.read).toHaveBeenCalledTimes(1);
    },
  );
  it('preserves absent metadata and bounds malformed, partial and oversized page text', async () => {
    const reader = makeConfluence();
    async function page(value: unknown) {
      vi.mocked(reader.read).mockImplementation(async (kind) =>
        reply(
          kind === 'page'
            ? { id: '123', body: { atlas_doc_format: { value } } }
            : { results: [], _links: {} },
        ),
      );
      const result = await run(reader);
      if (result.page.state !== 'available') throw new Error('Fixture page failed');
      return result.page.data;
    }
    expect(await page(undefined)).toMatchObject({
      title: { state: 'unavailable', reason: 'missing' },
      ownerId: { state: 'unavailable' },
      version: { state: 'unavailable' },
      content: { state: 'unavailable', reason: 'missing' },
    });
    expect((await page(null)).content).toMatchObject({ state: 'unavailable', reason: 'malformed' });
    expect((await page('not JSON')).content).toMatchObject({
      state: 'unavailable',
      reason: 'malformed',
    });
    expect((await page('x'.repeat(200001))).content).toMatchObject({
      state: 'unavailable',
      reason: 'limit',
    });
    expect(
      (await page(JSON.stringify(document({ type: 'unsupported-macro' })))).content,
    ).toMatchObject({ state: 'partial', reasons: ['unsupported-node'] });
    const text = (await page(JSON.stringify(document({ type: 'text', text: 'x'.repeat(25000) }))))
      .content;
    expect(text.state).toBe('partial');
    if ('text' in text) expect(text.text).toHaveLength(20000);
    expect((await page(JSON.stringify(document()))).content).toMatchObject({
      state: 'available',
      text: '',
    });
  });
  it('does not leak thrown transport errors or retry automatically', async () => {
    const reader = makeConfluence();
    vi.mocked(reader.read).mockRejectedValue(new Error('private detail'));
    const result = await run(reader);
    expect(result.page).toMatchObject({ state: 'failed', reason: 'upstream-error' });
    expect(JSON.stringify(result)).not.toContain('private detail');
    expect(reader.read).toHaveBeenCalledTimes(1);
  });
});
