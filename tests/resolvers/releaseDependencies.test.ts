import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { createContextHandlers } from '../../src/backend/resolvers/context.resolver';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import type { TeamworkGraphReader } from '../../src/backend/collectors/teamworkGraph.client';
import { TeamworkGraphCollector } from '../../src/backend/collectors/teamworkGraph.collector';
import { toTeamworkGraphSourceResult } from '../../src/shared/context/releaseContext';
import { makeJira, issue as rawJiraIssue } from '../fixtures/jira';

const context = {
  accountId: 'user-1',
  cloudId: 'cloud-12345678',
  extension: { project: { id: '100' } },
};
const payload = { release: { kind: 'version', id: '42' } };

let log: MockInstance<typeof console.error>;
beforeEach(() => {
  log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  log.mockRestore();
});

describe('getReleaseDependencies resolver', () => {
  it('constructs server-side ARIs from Jira issues in backend context and aggregates readiness', async () => {
    const jira = makeJira();
    vi.mocked(jira.search).mockResolvedValue({
      isLast: true,
      issues: [
        {
          ...rawJiraIssue,
          id: '101',
          key: 'PAY-1',
          fields: {
            ...rawJiraIssue.fields,
            issuelinks: [
              {
                id: '501',
                type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
                inwardIssue: { id: '901', key: 'PLAT-9' },
              },
            ],
          },
        },
      ],
    });

    const reader: TeamworkGraphReader = {
      queryHierarchy: vi.fn().mockResolvedValue({
        state: 'available',
        collectedAt: '2026-12-07T12:00:00.000Z',
        data: {
          jiraWorkItemHierarchy: {
            pageInfo: { hasNextPage: false },
            edges: [
              {
                node: {
                  __typename: 'JiraWorkItem',
                  id: 'ari:cloud:jira:cloud-12345678:issue/901',
                  key: 'PLAT-9',
                  summary: 'Gateway migration',
                  issueId: '901',
                  webUrl: 'https://contextguard-dev.atlassian.net/browse/PLAT-9',
                  resolvedAt: null,
                  status: {
                    name: 'In Progress',
                    statusCategory: { key: 'indeterminate', name: 'In Progress' },
                  },
                },
              },
            ],
          },
        },
      }),
    };

    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      undefined,
      new TeamworkGraphCollector(reader),
    );

    const response = await handlers.getReleaseDependencies({ payload, context });
    expect(response.ok).toBe(true);
    if (!response.ok) throw new Error('Expected ok response');
    expect(reader.queryHierarchy).toHaveBeenCalledWith({
      issueAri: 'ari:cloud:jira:cloud-12345678:issue/101',
      first: 25,
      after: undefined,
    });
    const source = toTeamworkGraphSourceResult(response.data);
    expect(source.state).toBe('available');
    if (source.state !== 'available') throw new Error('Expected available source');
    expect(source.data.dependencyStates).toHaveLength(1);
    expect(source.data.dependencyStates?.[0]).toMatchObject({
      state: 'collected',
      targetKey: 'PLAT-9',
      readiness: 'not-ready',
    });
  });

  it('rejects missing release selection and returns cloud-id-unavailable when cloudId is absent', async () => {
    const jira = makeJira();
    const reader: TeamworkGraphReader = { queryHierarchy: vi.fn() };
    const handlers = createContextHandlers(
      new JiraReleaseCollector(jira),
      undefined,
      new TeamworkGraphCollector(reader),
    );

    const badPayload = await handlers.getReleaseDependencies({ payload: {}, context });
    expect(badPayload).toEqual({
      ok: false,
      error: { code: 'INVALID_INPUT', message: expect.any(String) },
    });

    const missingCloud = await handlers.getReleaseDependencies({
      payload,
      context: { accountId: 'user-1', extension: { project: { id: '100' } } },
    });
    expect(missingCloud).toMatchObject({
      ok: true,
      data: { state: 'cloud-id-unavailable' },
    });
    expect(reader.queryHierarchy).not.toHaveBeenCalled();
  });
});
