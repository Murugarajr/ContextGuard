import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../../src/backend/utils/errors';
import { createContextHandlers } from '../../src/backend/resolvers/context.resolver';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { makeJira, issue } from '../fixtures/jira';
import { makeConfluence } from '../fixtures/confluence';
import { document, textLink, pageUrl, siteUrl } from '../fixtures/descriptions';

const context = { accountId: 'user-1', cloudId: 'cloud-1', extension: { project: { id: '100' } } };
const payload = { release: { kind: 'version', id: '42' }, issueId: '101', pageId: '123' };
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
    ['absent baseUrl', {}],
    ['non-object metadata', siteUrl],
    ['non-string baseUrl', { baseUrl: 123 }],
    ['unparsable baseUrl', { baseUrl: 'not a url' }],
    ['HTTP', { baseUrl: 'http://contextguard-dev.atlassian.net' }],
    ['credentials', { baseUrl: 'https://user:secret@contextguard-dev.atlassian.net' }],
    ['non-root path', { baseUrl: `${siteUrl}/jira` }],
    ['query', { baseUrl: `${siteUrl}/?x=1` }],
    ['fragment', { baseUrl: `${siteUrl}/#section` }],
    ['port', { baseUrl: 'https://contextguard-dev.atlassian.net:8443' }],
    ['gateway-shaped baseUrl', { baseUrl: 'https://api.atlassian.com/ex/jira/cloud-1' }],
    ['project self is never a substitute', { self: `${siteUrl}/rest/api/3/project/100` }],
  ])('returns site-unavailable for %s without requesting Confluence', async (_name, info) => {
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
  });
  it.each([
    ['PERMISSION_DENIED', new AppError('PERMISSION_DENIED', 'denied')],
    ['NOT_FOUND', new AppError('NOT_FOUND', 'missing')],
    ['RATE_LIMITED', new AppError('RATE_LIMITED', 'limited')],
    ['UPSTREAM_ERROR', new AppError('UPSTREAM_ERROR', 'upstream')],
    ['an uncoded transport error', new Error('private transport detail')],
  ])(
    'reports an explicit site-lookup-failed state when serverInfo rejects with %s',
    async (_name, error) => {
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
      expect(JSON.stringify(result)).not.toContain('private transport detail');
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
  });
});
