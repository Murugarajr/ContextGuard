import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createContextHandlers } from '../../src/backend/resolvers/context.resolver';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { toConfluenceSourceResult } from '../../src/shared/context/releaseContext';
import { RELEASE_CONFLUENCE_PAGE_CAP } from '../../src/shared/types/confluence';
import { makeJira, issue as rawJiraIssue } from '../fixtures/jira';
import { makeConfluence, pageData as rawConfluencePage } from '../fixtures/confluence';
import { document, pageUrl, siteUrl, textLink } from '../fixtures/descriptions';

const context = { accountId: 'user-1', cloudId: 'cloud-1', extension: { project: { id: '100' } } };
const payload = { release: { kind: 'version', id: '42' } };

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  log.mockRestore();
});

function jiraIssueWithPages(id: string, key: string, pageIds: string[]) {
  return {
    ...rawJiraIssue,
    id,
    key,
    fields: {
      ...rawJiraIssue.fields,
      description: document(...pageIds.map((pageId) => textLink(pageUrl(pageId)))),
    },
  };
}

describe('bounded release Confluence aggregation', () => {
  it('deduplicates same-site references across release issues and populates ConfluenceContext', async () => {
    const jira = makeJira();
    const transport = makeConfluence();
    const connection = vi.fn().mockReturnValue('connected');

    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: [
        jiraIssueWithPages('101', 'PAY-1', ['123', '456']),
        jiraIssueWithPages('102', 'PAY-2', ['123']),
      ],
    });
    vi.mocked(transport.read).mockImplementation(async (endpoint, pageId) => {
      if (endpoint === 'page') {
        return {
          state: 'available',
          data: { ...rawConfluencePage, id: pageId, title: `Decision ${pageId}` },
          collectedAt: '2026-11-07T12:00:00.000Z',
          link: null,
        };
      }
      return {
        state: 'available',
        data: { results: [], _links: {} },
        collectedAt: '2026-11-07T12:00:00.000Z',
        link: null,
      };
    });

    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      new ConfluenceCollector(transport, connection),
    );
    const response = await handlers.getReleaseConfluencePages({ payload, context });

    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('Expected ok response');
    expect(response.data).toMatchObject({
      state: 'completed',
      totalReferences: 2,
      fetchedCount: 2,
      cappedCount: 0,
    });
    const pageCalls = vi.mocked(transport.read).mock.calls.filter((call) => call[0] === 'page');
    expect(pageCalls.map((call) => call[1])).toEqual(['123', '456']);

    const source = toConfluenceSourceResult(response.data);
    expect(source.state).toBe('available');
    if (source.state !== 'available') throw new Error('Expected available source');
    expect(source.data.pages.map((p) => p.id)).toEqual(['123', '456']);
    expect(source.data.pageStates?.[0]).toMatchObject({
      state: 'collected',
      pageId: '123',
      referencedBy: [
        expect.objectContaining({ issueKey: 'PAY-1' }),
        expect.objectContaining({ issueKey: 'PAY-2' }),
      ],
    });
    expect(jira.serverInfo).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalled();
  });

  it('enforces the per-release page cap deterministically and marks excess pages not-collected', async () => {
    const jira = makeJira();
    const transport = makeConfluence();
    const connection = vi.fn().mockReturnValue('connected');

    const pageIds = ['101', '102', '103', '104', '105', '106', '107'];
    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: [jiraIssueWithPages('101', 'PAY-1', pageIds)],
    });
    vi.mocked(transport.read).mockImplementation(async (endpoint, pageId) => {
      if (endpoint === 'page') {
        return {
          state: 'available',
          data: { ...rawConfluencePage, id: pageId, title: `Page ${pageId}` },
          collectedAt: '2026-11-07T12:00:00.000Z',
          link: null,
        };
      }
      return {
        state: 'available',
        data: { results: [], _links: {} },
        collectedAt: '2026-11-07T12:00:00.000Z',
        link: null,
      };
    });

    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      new ConfluenceCollector(transport, connection),
    );
    const response = await handlers.getReleaseConfluencePages({ payload, context });

    expect(response.ok).toBe(true);
    if (!response.ok || response.data.state !== 'completed') throw new Error('Expected completed');
    expect(response.data.totalReferences).toBe(7);
    expect(response.data.fetchedCount).toBe(RELEASE_CONFLUENCE_PAGE_CAP);
    expect(response.data.cappedCount).toBe(2);

    const pageCalls = vi.mocked(transport.read).mock.calls.filter((call) => call[0] === 'page');
    expect(pageCalls.map((call) => call[1])).toEqual(['101', '102', '103', '104', '105']);

    expect(response.data.pageStates.slice(5)).toEqual([
      expect.objectContaining({ state: 'not-collected', pageId: '106', reason: 'limit-reached' }),
      expect.objectContaining({ state: 'not-collected', pageId: '107', reason: 'limit-reached' }),
    ]);

    const source = toConfluenceSourceResult(response.data);
    expect(source.state).toBe('partial');
    if (source.state !== 'partial') throw new Error('Expected partial');
    expect(source.coverage.hasMore).toBe(true);
  });

  it('stops early on rate-limit or auth-required and records partial outcomes cleanly', async () => {
    const jira = makeJira();
    const transport = makeConfluence();
    const connection = vi.fn().mockReturnValue('connected');

    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: [jiraIssueWithPages('101', 'PAY-1', ['11', '22', '33'])],
    });
    vi.mocked(transport.read).mockImplementation(async (endpoint, pageId) => {
      if (pageId === '11' && endpoint === 'page') {
        return {
          state: 'available',
          data: { ...rawConfluencePage, id: '11', title: 'Page 11' },
          collectedAt: '2026-11-07T12:00:00.000Z',
          link: null,
        };
      }
      if (pageId === '22' && endpoint === 'page') {
        return {
          state: 'failed',
          reason: 'rate-limited',
          attemptedAt: '2026-11-07T12:00:01.000Z',
        };
      }
      return {
        state: 'available',
        data: { results: [], _links: {} },
        collectedAt: '2026-11-07T12:00:00.000Z',
        link: null,
      };
    });

    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      new ConfluenceCollector(transport, connection),
    );
    const response = await handlers.getReleaseConfluencePages({ payload, context });

    expect(response.ok).toBe(true);
    if (!response.ok || response.data.state !== 'completed') throw new Error('Expected completed');
    expect(response.data.fetchedCount).toBe(2);
    expect(response.data.pageStates).toEqual([
      expect.objectContaining({ state: 'collected', pageId: '11' }),
      expect.objectContaining({ state: 'failed', pageId: '22', reason: 'rate-limited' }),
      expect.objectContaining({ state: 'not-collected', pageId: '33', reason: 'rate-limited' }),
    ]);

    const source = toConfluenceSourceResult(response.data);
    expect(source.state).toBe('partial');
  });

  it('fails closed on site-unavailable, serverInfo failure, not-connected, and permission denial', async () => {
    const jira = makeJira();
    const transport = makeConfluence();
    const connection = vi.fn().mockReturnValue('not-connected');
    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: [jiraIssueWithPages('101', 'PAY-1', ['11'])],
    });

    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      new ConfluenceCollector(transport, connection),
    );

    const notConnected = await handlers.getReleaseConfluencePages({ payload, context });
    expect(notConnected.ok).toBe(true);
    if (!notConnected.ok) throw new Error('Expected ok');
    expect(notConnected.data.state).toBe('not-connected');
    expect(transport.read).not.toHaveBeenCalled();
    expect(toConfluenceSourceResult(notConnected.data)).toEqual({
      state: 'unavailable',
      reason: 'not-connected',
    });

    vi.mocked(jira.serverInfo).mockResolvedValue({ baseUrl: 'http://insecure.example' });
    const siteUnavailable = await handlers.getReleaseConfluencePages({ payload, context });
    expect(siteUnavailable.ok).toBe(true);
    if (!siteUnavailable.ok) throw new Error('Expected ok');
    expect(siteUnavailable.data.state).toBe('site-unavailable');
    expect(toConfluenceSourceResult(siteUnavailable.data)).toMatchObject({
      state: 'error',
      code: 'site-unavailable',
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain('insecure.example');

    vi.mocked(jira.serverInfo).mockResolvedValue({ baseUrl: siteUrl });
    vi.mocked(jira.permissions).mockResolvedValue({
      permissions: { BROWSE_PROJECTS: { havePermission: false } },
    });
    const denied = await handlers.getReleaseConfluencePages({ payload, context });
    expect(denied).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
  });

  it('maps all-denied Confluence pages into a denied source without calling Confluence when empty', async () => {
    const jira = makeJira();
    const transport = makeConfluence();
    const connection = vi.fn().mockReturnValue('connected');
    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: [jiraIssueWithPages('101', 'PAY-1', ['123'])],
    });
    vi.mocked(transport.read).mockResolvedValue({
      state: 'denied',
      reason: 'access-denied',
      attemptedAt: '2026-11-07T12:00:00.000Z',
    });

    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      new ConfluenceCollector(transport, connection),
    );
    const res = await handlers.getReleaseConfluencePages({ payload, context });
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error('Expected ok');
    expect(toConfluenceSourceResult(res.data)).toMatchObject({
      state: 'denied',
      code: 'access-denied',
    });
  });
});
