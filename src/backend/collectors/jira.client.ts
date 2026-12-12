import api, { route } from '@forge/api';
import { AppError } from '../utils/errors';
import type { JiraReader } from './jira.types';

async function read<T>(response: {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}): Promise<T> {
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new AppError(
        'PERMISSION_DENIED',
        'You do not have permission to read this Jira context. Check Jira access and app consent.',
      );
    }
    if (response.status === 404) {
      throw new AppError(
        'NOT_FOUND',
        'This project or release is unavailable, or you do not have access.',
      );
    }
    if (response.status === 429) {
      throw new AppError(
        'RATE_LIMITED',
        'Jira is receiving too many requests. Wait a moment and retry.',
      );
    }
    throw new AppError('UPSTREAM_ERROR', 'Jira could not return this release. Try refreshing.');
  }
  return (await response.json()) as T;
}

/** All Jira calls deliberately use the invoking user; never elevate to asApp(). */
export const jiraReader: JiraReader = {
  project: async (id) => read(await api.asUser().requestJira(route`/rest/api/3/project/${id}`)),
  searchProjects: async (text) =>
    read(
      await api
        .asUser()
        .requestJira(route`/rest/api/3/project/search?query=${text}&maxResults=50&orderBy=name`),
    ),
  serverInfo: async () => {
    try {
      return await read(await api.asUser().requestJira(route`/rest/api/3/serverInfo`));
    } catch (error) {
      if (error instanceof AppError) throw error;
      // Transport rejection or an unreadable body is a lookup failure; its detail is never kept.
      throw new AppError('UPSTREAM_ERROR', 'Jira site metadata could not be read.');
    }
  },
  permissions: async (id) =>
    read(
      await api
        .asUser()
        .requestJira(route`/rest/api/3/mypermissions?projectId=${id}&permissions=BROWSE_PROJECTS`),
    ),
  issueTypes: async (id) =>
    read(await api.asUser().requestJira(route`/rest/api/3/issuetype/project?projectId=${id}`)),
  versions: async (id, startAt) =>
    read(
      await api
        .asUser()
        .requestJira(
          route`/rest/api/3/project/${id}/version?startAt=${startAt}&maxResults=50&orderBy=-sequence`,
        ),
    ),
  version: async (id) => read(await api.asUser().requestJira(route`/rest/api/3/version/${id}`)),
  issue: async (id) =>
    read(
      await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${id}?fields=summary,status,issuetype,project`),
    ),
  search: async (jql, nextPageToken) =>
    read(
      await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jql,
          maxResults: 50,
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
          ...(nextPageToken ? { nextPageToken } : {}),
        }),
      }),
    ),
  searchIds: async (jql, nextPageToken) =>
    read(
      await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        // Same query, page size and ID-only fields on every page; the token is not transformed.
        body: JSON.stringify({
          jql,
          maxResults: 100,
          fields: ['id'],
          ...(nextPageToken !== undefined ? { nextPageToken } : {}),
        }),
      }),
    ),
};
