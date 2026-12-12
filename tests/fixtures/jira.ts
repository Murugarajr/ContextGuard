import { vi } from 'vitest';
import type { JiraIssueData, JiraReader } from '../../src/backend/collectors/jira.types';
import { siteUrl } from './descriptions';

export const issue: JiraIssueData = {
  id: '101',
  key: 'PAY-1',
  fields: {
    summary: 'Verify refund receipt',
    status: { name: 'In progress', statusCategory: { key: 'indeterminate' } },
    issuetype: { id: '1', name: 'Task', hierarchyLevel: 0 },
    project: { id: '100' },
    assignee: null,
    updated: '2026-11-03T12:00:00Z',
  },
};

export function makeJira(): JiraReader {
  return {
    project: vi.fn().mockResolvedValue({ id: '100', key: 'PAY' }),
    searchProjects: vi.fn().mockResolvedValue({
      values: [{ id: '100', key: 'PAY', name: 'Atlas Payments' }],
      isLast: true,
    }),
    serverInfo: vi.fn().mockResolvedValue({ baseUrl: siteUrl }),
    permissions: vi
      .fn()
      .mockResolvedValue({ permissions: { BROWSE_PROJECTS: { havePermission: true } } }),
    issueTypes: vi
      .fn()
      .mockResolvedValue([{ id: '9', name: 'Initiative locale name', hierarchyLevel: 1 }]),
    versions: vi.fn().mockResolvedValue({
      values: [{ id: '42', name: 'Payments 4.2', projectId: 100, released: false }],
      isLast: true,
      startAt: 0,
    }),
    version: vi.fn().mockResolvedValue({ id: '42', name: 'Payments 4.2', projectId: 100 }),
    issue: vi.fn().mockResolvedValue({
      ...issue,
      id: '200',
      fields: { ...issue.fields, issuetype: { id: '9', name: 'Epic', hierarchyLevel: 1 } },
    }),
    search: vi.fn().mockResolvedValue({ issues: [issue], isLast: true }),
    searchIds: vi.fn().mockResolvedValue({ issues: [{ id: issue.id }], isLast: true }),
  };
}
