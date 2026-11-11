import { beforeEach, describe, expect, it, vi } from 'vitest';
import { jiraReader } from '../../src/backend/collectors/jira.client';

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
});
