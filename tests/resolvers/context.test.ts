import { describe, expect, it, vi } from 'vitest';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { createContextHandlers } from '../../src/backend/resolvers/context.resolver';
import { AppError } from '../../src/backend/utils/errors';
import { makeJira, issue } from '../fixtures/jira';
import { document, pageUrl, textLink } from '../fixtures/descriptions';

const context = { accountId: 'user-1', extension: { project: { id: '100' } } };
const setup = () => {
  const jira = makeJira();
  const handlers = createContextHandlers(new JiraReleaseCollector(jira));
  return { jira, ...handlers };
};

describe('release resolvers', () => {
  it('preserves PAY-style fix-version retrieval and normalizes its two visible Tasks', async () => {
    const { jira, getReleaseIssues } = setup();
    vi.mocked(jira.project).mockResolvedValue({ id: '10000', key: 'PAY' });
    vi.mocked(jira.version).mockResolvedValue({
      id: '10000',
      name: 'Atlas Payments v4.2',
      projectId: 10000,
      released: false,
    });
    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: ['Implement instant refund validation', 'Review refund processing requirements'].map(
        (summary, index) => ({
          ...issue,
          id: String(101 + index),
          key: `PAY-${index + 1}`,
          fields: {
            ...issue.fields,
            summary,
            project: { id: '10000' },
            issuetype: { id: '10001', name: 'Task' },
            status: { name: 'To Do', statusCategory: { key: 'new' } },
            assignee: { displayName: 'Fixture Owner' },
            labels: [],
            resolution: null,
            // Synthetic description evidence; not a claim about the live PAY issues.
            description: index === 0 ? document(textLink(pageUrl('123'))) : null,
          },
        }),
      ),
    });
    const result = await getReleaseIssues({
      context: { ...context, extension: { project: { id: '10000' } } },
      payload: { release: { kind: 'version', id: '10000' } },
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        release: { title: 'Atlas Payments v4.2', status: 'Unreleased' },
        issues: [1, 2].map((index) => ({
          key: `PAY-${index}`,
          status: 'To Do',
          statusCategory: 'new',
          type: 'Task',
          assignee: 'Fixture Owner',
          labels: { state: 'available', value: [] },
          resolution: { state: 'available', value: null },
          descriptionReferences: {
            state: 'available',
            extraction: 'complete',
            source: { issueKey: `PAY-${index}`, collectedAt: expect.any(String) },
            references: index === 1 ? [{ pageId: '123', relationship: 'references' }] : [],
          },
          evidence: { source: 'jira', objectKey: `PAY-${index}`, url: `/browse/PAY-${index}` },
          collectedAt: expect.any(String),
        })),
        coverage: {
          scope: 'visible-issues-in-selected-release',
          startedFromFirstPage: true,
          pagesRetrieved: 1,
          uniqueIssuesLoaded: 2,
          hasMore: false,
        },
      },
    });
    expect(jira.search).toHaveBeenCalledWith(
      'project = 10000 AND fixVersion = 10000 ORDER BY key ASC',
      undefined,
    );
    expect(jira.permissions).toHaveBeenCalledWith('10000');
  });

  it('deduplicates one page and reports only that page of visible issue coverage', async () => {
    const { jira, getReleaseIssues } = setup();
    vi.mocked(jira.search).mockResolvedValue({
      issues: [issue, issue],
      isLast: false,
      nextPageToken: 'next',
    });
    const result = await getReleaseIssues({
      context,
      payload: { release: { kind: 'version', id: '42' } },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('Expected fixture success');
    expect(result.data.issues).toHaveLength(1);
    expect(result.data.coverage).toEqual({
      scope: 'visible-issues-in-selected-release',
      startedFromFirstPage: true,
      pagesRetrieved: 1,
      uniqueIssuesLoaded: 1,
      hasMore: true,
      firstCollectedAt: result.data.collectedAt,
      lastCollectedAt: result.data.collectedAt,
    });
    expect(result.data.issues[0]?.collectedAt).toBe(result.data.collectedAt);
  });

  it('does not present a continuation page as the entire visible result set', async () => {
    const { jira, getReleaseIssues } = setup();
    vi.mocked(jira.search).mockResolvedValue({ issues: [], isLast: true });
    const result = await getReleaseIssues({
      context,
      payload: { release: { kind: 'version', id: '42' }, nextPageToken: 'continuation' },
    });
    expect(result).toMatchObject({
      ok: true,
      data: {
        issues: [],
        coverage: {
          startedFromFirstPage: false,
          uniqueIssuesLoaded: 0,
          pagesRetrieved: 1,
          hasMore: false,
        },
      },
    });
  });

  it('lists versions and epic types using hierarchy rather than translated names', async () => {
    const { jira, listReleases } = setup();
    const result = await listReleases({ context, payload: {} });
    expect(result).toMatchObject({
      ok: true,
      data: {
        releases: [
          { kind: 'version', id: '42' },
          { kind: 'epic', id: '101' },
        ],
      },
    });
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND issuetype in (9) ORDER BY updated DESC, key ASC',
      undefined,
    );
  });

  it('pins the project to the backend context, ignoring payload overrides', async () => {
    const { jira, getReleaseIssues } = setup();
    const result = await getReleaseIssues({
      context,
      payload: { projectId: '999', release: { kind: 'version', id: '42' } },
    });
    expect(result).toMatchObject({
      ok: true,
      data: { issues: [{ key: 'PAY-1', assignee: null, url: '/browse/PAY-1' }] },
    });
    expect(jira.permissions).toHaveBeenCalledWith('100');
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND fixVersion = 42 ORDER BY key ASC',
      undefined,
    );
  });

  it('includes the epic itself and its immediate project children', async () => {
    const { jira, getReleaseIssues } = setup();
    expect(
      await getReleaseIssues({ context, payload: { release: { kind: 'epic', id: '200' } } }),
    ).toMatchObject({ ok: true });
    expect(jira.search).toHaveBeenCalledWith(
      'project = 100 AND (parent = 200 OR id = 200) ORDER BY key ASC',
      undefined,
    );
  });

  it.each(['version', 'epic'] as const)(
    'rejects a %s from another project before issue search',
    async (kind) => {
      const { jira, getReleaseIssues } = setup();
      vi.mocked(jira.version).mockResolvedValue({ id: '42', name: 'Hidden', projectId: 999 });
      vi.mocked(jira.issue).mockResolvedValue({
        ...issue,
        fields: { ...issue.fields, project: { id: '999' } },
      });
      expect(
        await getReleaseIssues({ context, payload: { release: { kind, id: '42' } } }),
      ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
      expect(jira.search).not.toHaveBeenCalled();
    },
  );

  it('rejects a non-epic root', async () => {
    const { jira, getReleaseIssues } = setup();
    vi.mocked(jira.issue).mockResolvedValue(issue);
    expect(
      await getReleaseIssues({ context, payload: { release: { kind: 'epic', id: '101' } } }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
  });

  it('denies missing Browse Projects permission before reading releases', async () => {
    const { jira, listReleases } = setup();
    vi.mocked(jira.permissions).mockResolvedValue({ permissions: {} });
    expect(await listReleases({ context, payload: {} })).toMatchObject({
      ok: false,
      error: { code: 'PERMISSION_DENIED' },
    });
    expect(jira.versions).not.toHaveBeenCalled();
    expect(jira.search).not.toHaveBeenCalled();
  });

  it('denies unauthenticated calls', async () => {
    const { jira, listReleases } = setup();
    expect(
      await listReleases({ context: { extension: context.extension }, payload: {} }),
    ).toMatchObject({ ok: false, error: { code: 'PERMISSION_DENIED' } });
    expect(jira.permissions).not.toHaveBeenCalled();
  });

  it.each(['42 OR project = 999', '-1', '0', '', 42, null])(
    'rejects invalid release ID %j before API calls',
    async (id) => {
      const { jira, getReleaseIssues } = setup();
      expect(
        await getReleaseIssues({ context, payload: { release: { kind: 'version', id } } }),
      ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
      expect(jira.permissions).not.toHaveBeenCalled();
    },
  );

  it.each([
    { nextPageToken: '' },
    { nextPageToken: 3 },
    { release: { kind: 'deployment', id: '42' } },
  ])('rejects malformed input %j', async (override) => {
    const { getReleaseIssues } = setup();
    expect(
      await getReleaseIssues({
        context,
        payload: { release: { kind: 'version', id: '42' }, ...override },
      }),
    ).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
  });

  it('returns and forwards enhanced-search pagination tokens', async () => {
    const { jira, getReleaseIssues } = setup();
    vi.mocked(jira.search).mockResolvedValue({
      issues: [issue],
      isLast: false,
      nextPageToken: 'page-two',
    });
    const payload = { release: { kind: 'version', id: '42' } };
    expect(await getReleaseIssues({ context, payload })).toMatchObject({
      ok: true,
      data: { nextPageToken: 'page-two' },
    });
    vi.mocked(jira.search).mockResolvedValue({ issues: [], isLast: true });
    expect(
      await getReleaseIssues({ context, payload: { ...payload, nextPageToken: 'page-two' } }),
    ).toMatchObject({ ok: true, data: { issues: [], nextPageToken: undefined } });
    expect(jira.search).toHaveBeenLastCalledWith(expect.any(String), 'page-two');
    expect(jira.permissions).toHaveBeenCalledTimes(2);
  });

  it.each([{}, { nextPageToken: 'previous' }])(
    'rejects incomplete or repeated pagination %j',
    async (page) => {
      const { jira, getReleaseIssues } = setup();
      vi.mocked(jira.search).mockResolvedValue({ issues: [issue], isLast: false, ...page });
      expect(
        await getReleaseIssues({
          context,
          payload: { release: { kind: 'version', id: '42' }, nextPageToken: 'previous' },
        }),
      ).toMatchObject({ ok: false, error: { code: 'UPSTREAM_ERROR' } });
    },
  );

  it('advances versions by returned page length and filters archived releases', async () => {
    const { jira, listReleases } = setup();
    vi.mocked(jira.versions).mockResolvedValue({
      values: [{ id: '42', name: 'Old', projectId: 100, archived: true }],
      startAt: 50,
      isLast: false,
    });
    expect(
      await listReleases({ context, payload: { versionStartAt: 50, epicsDone: true } }),
    ).toMatchObject({ ok: true, data: { releases: [], versionStartAt: 51 } });
    expect(jira.search).not.toHaveBeenCalled();
  });

  it('handles projects without epics and empty release lists', async () => {
    const { jira, listReleases } = setup();
    vi.mocked(jira.issueTypes).mockResolvedValue([]);
    vi.mocked(jira.versions).mockResolvedValue({ values: [], startAt: 0, isLast: true });
    expect(await listReleases({ context, payload: {} })).toMatchObject({
      ok: true,
      data: { releases: [] },
    });
    expect(jira.search).not.toHaveBeenCalled();
  });

  it('returns typed upstream errors without leaking response content', async () => {
    const { jira, listReleases } = setup();
    vi.mocked(jira.project).mockRejectedValue(new AppError('NOT_FOUND', 'Project unavailable.'));
    expect(await listReleases({ context, payload: {} })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND', message: 'Project unavailable.' },
    });
  });

  it.each(['versions', 'issueTypes', 'search'] as const)(
    'does not return an empty or partial release list when %s fails',
    async (source) => {
      const { jira, listReleases } = setup();
      vi.mocked(jira[source]).mockRejectedValue(
        new AppError('UPSTREAM_ERROR', 'Release discovery failed.'),
      );
      const result = await listReleases({ context, payload: {} });
      expect(result).toEqual({
        ok: false,
        error: { code: 'UPSTREAM_ERROR', message: 'Release discovery failed.' },
      });
      expect(result).not.toHaveProperty('data');
    },
  );

  it.each(['version', 'search'] as const)(
    'does not return empty issues when %s fails for a selected fix version',
    async (source) => {
      const { jira, getReleaseIssues } = setup();
      vi.mocked(jira[source]).mockRejectedValue(
        new AppError('UPSTREAM_ERROR', 'Issue retrieval failed.'),
      );
      const result = await getReleaseIssues({
        context,
        payload: { release: { kind: 'version', id: '42' } },
      });
      expect(result).toEqual({
        ok: false,
        error: { code: 'UPSTREAM_ERROR', message: 'Issue retrieval failed.' },
      });
      expect(result).not.toHaveProperty('data');
    },
  );

  it('sanitises unexpected errors and logs no raw user data', async () => {
    const { jira, listReleases } = setup();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      vi.mocked(jira.project).mockRejectedValue(new Error('secret-user-content'));
      const result = await listReleases({ context, payload: {} });
      expect(JSON.stringify(result)).not.toContain('secret-user-content');
      expect(log).toHaveBeenCalledWith('{"event":"resolver_failed","code":"UPSTREAM_ERROR"}');
    } finally {
      log.mockRestore();
    }
  });
});
