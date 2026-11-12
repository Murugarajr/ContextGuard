import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { AppError } from '../../src/backend/utils/errors';
import { createContextHandlers } from '../../src/backend/resolvers/context.resolver';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { makeJira, issue } from '../fixtures/jira';
import { makeConfluence } from '../fixtures/confluence';
import { document, textLink, pageUrl, siteUrl } from '../fixtures/descriptions';

const context = { accountId: 'user-1', cloudId: 'cloud-1', extension: { project: { id: '100' } } };
const payload = { release: { kind: 'version', id: '42' }, issueId: '101', pageId: '123' };

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  log.mockRestore();
});
const loggedText = () => JSON.stringify(log.mock.calls);

function setup() {
  const jira = makeJira(),
    transport = makeConfluence(),
    connection = vi.fn().mockReturnValue('connected');
  vi.mocked(jira.search).mockResolvedValue({
    issues: [
      {
        ...issue,
        fields: {
          ...issue.fields,
          description: document(
            textLink(pageUrl('123')),
            textLink('/wiki/pages/viewpage.action?pageId=123'),
          ),
        },
      },
    ],
    isLast: true,
  });
  const handlers = createContextHandlers(
    new JiraReleaseCollector(jira),
    new ConfluenceCollector(transport, connection),
  );
  return {
    jira,
    transport,
    connection,
    get: (data: unknown = payload, ctx: unknown = context) =>
      handlers.getConfluencePage({ payload: data, context: ctx }),
  };
}

describe('selected Confluence reference resolver authorization', () => {
  it('revalidates user/project/release/issue and fresh description, deduplicating repeated references before one page collection', async () => {
    const { get, jira, transport, connection } = setup();
    const result = await get({
      ...payload,
      siteUrl: 'https://elsewhere.atlassian.net',
      url: 'https://elsewhere.atlassian.net/wiki/pages/999',
      cloudId: 'spoofed',
      projectId: '999',
      baseUrl: 'https://elsewhere.atlassian.net',
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        pageId: '123',
        reference: {
          relationship: 'references',
          basis: 'hyperlink-in-collected-description',
          origin: siteUrl,
          occurrences: [{}, {}],
        },
        page: { state: 'available' },
      },
    });
    expect(jira.permissions).toHaveBeenCalledWith('100');
    expect(jira.version).toHaveBeenCalledWith('42');
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND fixVersion = 42 AND id = 101 ORDER BY key ASC',
    );
    expect(connection).toHaveBeenCalledWith('cloud-1');
    expect(jira.serverInfo).toHaveBeenCalledTimes(1);
    expect(jira.serverInfo).toHaveBeenCalledWith();
    expect(transport.read).toHaveBeenCalledTimes(3);
    expect(vi.mocked(transport.read).mock.calls.filter((c) => c[0] === 'page')).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
  });
  it.each(['issueId', 'pageId'] as const)(
    'rejects invalid %s before Jira/Confluence reads',
    async (key) => {
      const { get, jira, transport } = setup();
      expect(await get({ ...payload, [key]: '1 OR id > 0' })).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' },
      });
      expect(jira.permissions).not.toHaveBeenCalled();
      expect(transport.read).not.toHaveBeenCalled();
    },
  );
  it('rejects unsigned requests and denied project access before Confluence transport', async () => {
    const { get, jira, transport } = setup();
    expect(await get(payload, { extension: context.extension })).toMatchObject({
      ok: false,
      error: { code: 'PERMISSION_DENIED' },
    });
    vi.mocked(jira.permissions).mockResolvedValue({
      permissions: { BROWSE_PROJECTS: { havePermission: false } },
    });
    expect(await get()).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(jira.serverInfo).not.toHaveBeenCalled();
    expect(transport.read).not.toHaveBeenCalled();
  });
  it('rejects a release from another project', async () => {
    const { get, jira, transport } = setup();
    vi.mocked(jira.version).mockResolvedValue({ id: '42', name: 'Other', projectId: 999 });
    expect(await get()).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(jira.search).not.toHaveBeenCalled();
    expect(transport.read).not.toHaveBeenCalled();
  });
  it.each([
    { issues: [] },
    { issues: [{ ...issue, fields: { ...issue.fields, project: { id: '999' } } }] },
  ])('rejects no-longer-visible or wrong-project issue results', async ({ issues }) => {
    const { get, jira, transport } = setup();
    vi.mocked(jira.search).mockResolvedValue({ issues, isLast: true });
    expect(await get()).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(jira.serverInfo).not.toHaveBeenCalled();
    expect(transport.read).not.toHaveBeenCalled();
  });
  it.each([
    null,
    document(textLink('https://other.atlassian.net/wiki/spaces/SD/pages/123/page')),
    document(textLink('/wiki/spaces/SD/pages/999/page')),
    document({ type: 'unsupported', content: [] }),
  ])('rejects absent, removed or unsupported same-site reference evidence', async (description) => {
    const { get, jira, transport, connection } = setup();
    vi.mocked(jira.search).mockResolvedValue({
      issues: [{ ...issue, fields: { ...issue.fields, description } }],
      isLast: true,
    });
    expect(await get()).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(jira.serverInfo).toHaveBeenCalledTimes(1);
    expect(connection).not.toHaveBeenCalled();
    expect(transport.read).not.toHaveBeenCalled();
  });
  it.each([
    ['absent baseUrl', {}, 'missing'],
    ['non-object metadata', siteUrl, 'not-object'],
    ['non-string baseUrl', { baseUrl: 123 }, 'not-string'],
    ['unparsable baseUrl', { baseUrl: 'not a url' }, 'unparsable'],
    ['HTTP', { baseUrl: 'http://contextguard-dev.atlassian.net' }, 'not-https'],
    [
      'credentials',
      { baseUrl: 'https://user:secret@contextguard-dev.atlassian.net' },
      'credentials',
    ],
    ['non-root path', { baseUrl: `${siteUrl}/jira` }, 'path'],
    ['query', { baseUrl: `${siteUrl}/?x=1` }, 'query'],
    ['fragment', { baseUrl: `${siteUrl}/#section` }, 'fragment'],
    ['port', { baseUrl: 'https://contextguard-dev.atlassian.net:8443' }, 'port'],
    ['gateway-shaped baseUrl', { baseUrl: 'https://api.atlassian.com/ex/jira/cloud-1' }, 'path'],
    [
      'project self is never a substitute',
      { self: `${siteUrl}/rest/api/3/project/100` },
      'missing',
    ],
  ])(
    'returns site-unavailable for %s without requesting Confluence',
    async (_name, info, reason) => {
      const { get, jira, transport, connection } = setup();
      vi.mocked(jira.serverInfo).mockResolvedValue(info);
      const result = await get();
      expect(result).toMatchObject({
        ok: true,
        data: {
          pageId: '123',
          reference: null,
          page: { state: 'unavailable', reason: 'site-unavailable' },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      });
      if (!result.ok) throw new Error('Expected a returned collection');
      expect(result.data.attemptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(JSON.stringify(result.data)).not.toContain('collectedAt');
      expect(jira.serverInfo).toHaveBeenCalledTimes(1);
      expect(connection).not.toHaveBeenCalled();
      expect(transport.read).not.toHaveBeenCalled();
      expect(log.mock.calls).toEqual([
        [JSON.stringify({ event: 'site_identity_rejected', reason })],
      ]);
    },
  );
  it.each([
    [
      'path, query and fragment',
      'https://SENTINELHOST.atlassian.net/SENTINELPATH?SENTINELQUERY=1#SENTINELFRAG',
      'path',
    ],
    ['credentials', 'https://SENTINELUSER:SENTINELPASS@SENTINELHOST.atlassian.net', 'credentials'],
    ['an unparsable value', 'SENTINELHOST SENTINELPATH not a url', 'unparsable'],
  ])(
    'logs only the reason code for a rejected %s baseUrl, never any URL value',
    async (_name, baseUrl, reason) => {
      const { get, jira } = setup();
      vi.mocked(jira.serverInfo).mockResolvedValue({ baseUrl });
      const result = await get();
      expect(result).toMatchObject({
        ok: true,
        data: { page: { state: 'unavailable', reason: 'site-unavailable' } },
      });
      expect(log.mock.calls).toEqual([
        [JSON.stringify({ event: 'site_identity_rejected', reason })],
      ]);
      // The URL parser lowercases hosts, so compare case-insensitively.
      for (const sentinel of [
        'SENTINELHOST',
        'SENTINELPATH',
        'SENTINELQUERY',
        'SENTINELFRAG',
        'SENTINELUSER',
        'SENTINELPASS',
      ]) {
        expect(loggedText().toLowerCase()).not.toContain(sentinel.toLowerCase());
        expect(JSON.stringify(result).toLowerCase()).not.toContain(sentinel.toLowerCase());
      }
      expect(loggedText().toLowerCase()).not.toContain('sentinel');
    },
  );
  it('lets an unexpected serverInfo error surface as a resolver failure, not site-lookup-failed', async () => {
    const { get, jira, transport, connection } = setup();
    vi.mocked(jira.serverInfo).mockRejectedValue(new TypeError('SENTINELBUG unexpected detail'));
    const result = await get();
    expect(result).toEqual({
      ok: false,
      error: { code: 'UPSTREAM_ERROR', message: 'Jira could not be reached. Try again.' },
    });
    expect(log.mock.calls).toEqual([
      [JSON.stringify({ event: 'resolver_failed', code: 'UPSTREAM_ERROR' })],
    ]);
    expect(loggedText()).not.toContain('site_lookup_failed');
    expect(loggedText() + JSON.stringify(result)).not.toContain('SENTINEL');
    expect(jira.serverInfo).toHaveBeenCalledTimes(1);
    expect(connection).not.toHaveBeenCalled();
    expect(transport.read).not.toHaveBeenCalled();
  });
  it.each([
    ['PERMISSION_DENIED', new AppError('PERMISSION_DENIED', 'SENTINELMESSAGE denied')],
    ['NOT_FOUND', new AppError('NOT_FOUND', 'SENTINELMESSAGE missing')],
    ['RATE_LIMITED', new AppError('RATE_LIMITED', 'SENTINELMESSAGE limited')],
    ['UPSTREAM_ERROR', new AppError('UPSTREAM_ERROR', 'SENTINELMESSAGE upstream')],
  ] as const)(
    'reports an explicit site-lookup-failed state when serverInfo rejects with %s',
    async (code, error) => {
      const { get, jira, transport, connection } = setup();
      vi.mocked(jira.serverInfo).mockRejectedValue(error);
      const result = await get();
      expect(result).toMatchObject({
        ok: true,
        data: {
          pageId: '123',
          reference: null,
          page: { state: 'unavailable', reason: 'site-lookup-failed' },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      });
      if (!result.ok) throw new Error('Expected a returned collection');
      expect(result.data.attemptedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(JSON.stringify(result.data)).not.toContain('collectedAt');
      expect(JSON.stringify(result)).not.toContain('SENTINEL');
      expect(log.mock.calls).toEqual([[JSON.stringify({ event: 'site_lookup_failed', code })]]);
      expect(loggedText()).not.toContain('SENTINEL');
      expect(jira.serverInfo).toHaveBeenCalledTimes(1);
      expect(connection).not.toHaveBeenCalled();
      expect(transport.read).not.toHaveBeenCalled();
    },
  );
  it('preserves epic membership scoping and collects one page from the base fixture without self', async () => {
    const { get, jira, transport } = setup();
    expect(await jira.project('100')).not.toHaveProperty('self');
    expect(await get({ ...payload, release: { kind: 'epic', id: '200' } })).toMatchObject({
      ok: true,
      data: { pageId: '123', reference: { origin: siteUrl }, page: { state: 'available' } },
    });
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND (parent = 200 OR id = 200) AND id = 101 ORDER BY key ASC',
    );
    expect(jira.serverInfo).toHaveBeenCalledTimes(1);
    expect(vi.mocked(transport.read).mock.calls.filter((c) => c[0] === 'page')).toHaveLength(1);
    expect(log).not.toHaveBeenCalled();
  });
});
