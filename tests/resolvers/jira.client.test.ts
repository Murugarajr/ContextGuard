import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { jiraReader } from '../../src/backend/collectors/jira.client';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { AppError } from '../../src/backend/utils/errors';
import { makeJira } from '../fixtures/jira';

const { requestJira, asUser, asApp } = vi.hoisted(() => {
  const requestJira = vi.fn();
  return { requestJira, asUser: vi.fn(() => ({ requestJira })), asApp: vi.fn() };
});

vi.mock('@forge/api', () => ({
  default: { asUser, asApp },
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce(
      (text, part, index) =>
        text + part + (index < values.length ? encodeURIComponent(String(values[index])) : ''),
      '',
    ),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('Jira transport', () => {
  it('searches projects as the user with the text encoded as one query value', async () => {
    requestJira.mockResolvedValue({ ok: true, status: 200, json: async () => ({ values: [] }) });
    await jiraReader.searchProjects('Atlas & Co&maxResults=999');
    expect(asUser).toHaveBeenCalledTimes(1);
    expect(asApp).not.toHaveBeenCalled();
    expect(requestJira.mock.calls[0]![0]).toBe(
      '/rest/api/3/project/search?query=Atlas%20%26%20Co%26maxResults%3D999&maxResults=50&orderBy=name',
    );
  });

  it('uses asUser for every endpoint and enhanced JQL search with explicit fields', async () => {
    requestJira.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    await jiraReader.project('100');
    await jiraReader.permissions('100');
    await jiraReader.issueTypes('100');
    await jiraReader.versions('100', 50);
    await jiraReader.version('42');
    await jiraReader.issue('200');
    await jiraReader.search('project = 100 AND fixVersion = 42', 'next');
    expect(asUser).toHaveBeenCalledTimes(7);
    expect(asApp).not.toHaveBeenCalled();
    const [path, options] = requestJira.mock.calls[6]!;
    expect(path).toBe('/rest/api/3/search/jql');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toMatchObject({
      jql: 'project = 100 AND fixVersion = 42',
      maxResults: 50,
      nextPageToken: 'next',
      fields: [
        'summary',
        'status',
        'issuetype',
        'assignee',
        'updated',
        'labels',
        'resolution',
        'description',
        'reporter',
        'issuelinks',
        'parent',
        'subtasks',
        'fixVersions',
        'comment',
        'project',
      ],
    });
  });

  it.each([
    [401, 'PERMISSION_DENIED'],
    [403, 'PERMISSION_DENIED'],
    [404, 'NOT_FOUND'],
    [429, 'RATE_LIMITED'],
    [500, 'UPSTREAM_ERROR'],
    [400, 'UPSTREAM_ERROR'],
  ])('maps HTTP %s to a safe %s error', async (status, code) => {
    const json = vi.fn().mockResolvedValue({ token: 'secret' });
    requestJira.mockResolvedValue({ ok: false, status, json });
    await expect(jiraReader.project('100')).rejects.toMatchObject({ code });
    await expect(jiraReader.serverInfo()).rejects.toMatchObject({ code });
    expect(json).not.toHaveBeenCalled();
  });

  it('reads instance metadata with one asUser GET to the fixed serverInfo route, returning JSON unchanged', async () => {
    const payload = { baseUrl: 'https://example.atlassian.net', displayUrl: 'ignored' };
    requestJira.mockResolvedValue({ ok: true, status: 200, json: async () => payload });
    await expect(jiraReader.serverInfo()).resolves.toBe(payload);
    expect(asUser).toHaveBeenCalledTimes(1);
    expect(asApp).not.toHaveBeenCalled();
    expect(requestJira).toHaveBeenCalledTimes(1);
    expect(requestJira.mock.calls[0]).toEqual(['/rest/api/3/serverInfo']);
  });

  it.each([
    ['an uncoded transport error', new Error('SENTINELTRANSPORT private transport detail')],
    ['a fetch TypeError', new TypeError('SENTINELTRANSPORT fetch failed')],
  ])('converts %s from serverInfo into a fixed UPSTREAM_ERROR', async (_name, failure) => {
    requestJira.mockRejectedValue(failure);
    const error = await jiraReader.serverInfo().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: 'UPSTREAM_ERROR',
      message: 'Jira site metadata could not be read.',
    });
    expect(JSON.stringify(error) + String(error)).not.toContain('SENTINEL');
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('re-checks snapshot visibility with one asUser ID-only search of at most 100 results', async () => {
    const payload = { issues: [{ id: '101' }], isLast: true };
    requestJira.mockResolvedValue({ ok: true, status: 200, json: async () => payload });
    await expect(jiraReader.searchIds('project = 100 AND id in (101)')).resolves.toBe(payload);
    expect(asUser).toHaveBeenCalledTimes(1);
    expect(asApp).not.toHaveBeenCalled();
    const [path, options] = requestJira.mock.calls[0]!;
    expect(path).toBe('/rest/api/3/search/jql');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual({
      jql: 'project = 100 AND id in (101)',
      maxResults: 100,
      fields: ['id'],
    });
  });

  it('sends a continuation token unchanged, with the same query, page size and fields, as the user', async () => {
    requestJira.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ issues: [], isLast: true }),
    });
    const jql = 'project = 100 AND id in (101,102)';
    const token = '  opaque/Token+==  ';
    await jiraReader.searchIds(jql);
    await jiraReader.searchIds(jql, token);
    expect(asUser).toHaveBeenCalledTimes(2);
    expect(asApp).not.toHaveBeenCalled();
    const [first, second] = requestJira.mock.calls.map(([, options]) => JSON.parse(options.body));
    expect(first).toEqual({ jql, maxResults: 100, fields: ['id'] });
    expect(first).not.toHaveProperty('nextPageToken');
    expect(second).toEqual({ jql, maxResults: 100, fields: ['id'], nextPageToken: token });
    expect(requestJira.mock.calls.map(([path]) => path)).toEqual([
      '/rest/api/3/search/jql',
      '/rest/api/3/search/jql',
    ]);
  });

  it('converts an unreadable serverInfo body into a fixed UPSTREAM_ERROR', async () => {
    const json = vi.fn().mockRejectedValue(new SyntaxError('SENTINELBODY unexpected token'));
    requestJira.mockResolvedValue({ ok: true, status: 200, json });
    const error = await jiraReader.serverInfo().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({
      code: 'UPSTREAM_ERROR',
      message: 'Jira site metadata could not be read.',
    });
    expect(String(error)).not.toContain('SENTINEL');
    expect(json).toHaveBeenCalledTimes(1);
  });
});

describe('serverInfo lookup failures through the collector', () => {
  let log: MockInstance<typeof console.error>;
  beforeEach(() => {
    log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    log.mockRestore();
  });

  const failures: [string, () => void, string][] = [
    [
      'HTTP 401',
      () => requestJira.mockResolvedValue({ ok: false, status: 401 }),
      'PERMISSION_DENIED',
    ],
    [
      'HTTP 403',
      () => requestJira.mockResolvedValue({ ok: false, status: 403 }),
      'PERMISSION_DENIED',
    ],
    ['HTTP 404', () => requestJira.mockResolvedValue({ ok: false, status: 404 }), 'NOT_FOUND'],
    ['HTTP 429', () => requestJira.mockResolvedValue({ ok: false, status: 429 }), 'RATE_LIMITED'],
    ['HTTP 500', () => requestJira.mockResolvedValue({ ok: false, status: 500 }), 'UPSTREAM_ERROR'],
    ['HTTP 503', () => requestJira.mockResolvedValue({ ok: false, status: 503 }), 'UPSTREAM_ERROR'],
    [
      'transport rejection',
      () => requestJira.mockRejectedValue(new TypeError('SENTINELTRANSPORT fetch failed')),
      'UPSTREAM_ERROR',
    ],
    [
      'json() failure',
      () =>
        requestJira.mockResolvedValue({
          ok: true,
          status: 200,
          json: () => Promise.reject(new SyntaxError('SENTINELBODY unexpected token')),
        }),
      'UPSTREAM_ERROR',
    ],
  ];

  it.each(failures)(
    'delivers %s to the collector as an AppError and ends as site-lookup-failed',
    async (_name, arrange, code) => {
      arrange();
      const serverInfo = vi.fn(() => jiraReader.serverInfo());
      const collector = new JiraReleaseCollector({ ...makeJira(), serverInfo });
      const result = await collector.reference('100', { kind: 'version', id: '42' }, '101', '123');
      expect(result).toEqual({ state: 'site-lookup-failed' });
      expect(serverInfo).toHaveBeenCalledTimes(1);
      await expect(serverInfo.mock.results[0]!.value).rejects.toBeInstanceOf(AppError);
      expect(log.mock.calls).toEqual([[JSON.stringify({ event: 'site_lookup_failed', code })]]);
      expect(JSON.stringify(log.mock.calls).toLowerCase()).not.toContain('sentinel');
    },
  );
});
