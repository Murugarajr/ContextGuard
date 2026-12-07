import { describe, expect, it, vi } from 'vitest';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { TeamworkGraphReader } from '../../src/backend/collectors/teamworkGraph.client';
import { TeamworkGraphCollector } from '../../src/backend/collectors/teamworkGraph.collector';
import { toTeamworkGraphSourceResult } from '../../src/shared/context/releaseContext';
import {
  TEAMWORK_GRAPH_DEPENDENCY_CAP,
  TEAMWORK_GRAPH_MAX_REQUESTS,
} from '../../src/shared/types/dependency';
import { blockerIssue } from '../fixtures/releaseContext';

const collectedAt = '2026-12-07T12:00:00.000Z';
const cloudId = 'cloud-12345678';

function makeIssue(id: string, key: string, extLinks: Array<{ id: string; key: string }> = []) {
  return {
    ...blockerIssue,
    id,
    key,
    url: `/browse/${key}`,
    labels: { state: 'available' as const, value: [] },
    resolution: { state: 'available' as const, value: null },
    jiraContext: normalizeJiraContext(
      {
        issuelinks: extLinks.map((target, index) => ({
          id: String(500 + index),
          type: {
            id: '10000',
            name: 'Blocks',
            inward: 'is blocked by',
            outward: 'blocks',
          },
          inwardIssue: { id: target.id, key: target.key },
        })),
      },
      key,
      collectedAt,
    ),
  };
}

function makeNode(
  issueId: string,
  key: string,
  categoryKey: string | undefined,
  statusName?: string,
) {
  return {
    node: {
      __typename: 'JiraWorkItem',
      id: `ari:cloud:jira:${cloudId}:issue/${issueId}`,
      key,
      summary: `Summary for ${key}`,
      issueId,
      webUrl: `https://contextguard-dev.atlassian.net/browse/${key}`,
      resolvedAt: categoryKey === 'done' ? '2026-12-06T10:00:00.000Z' : null,
      status: categoryKey
        ? {
            name: statusName ?? categoryKey,
            statusCategory: { key: categoryKey, name: categoryKey },
          }
        : undefined,
    },
  };
}

describe('TeamworkGraphCollector bounded collection', () => {
  it('constructs server-side ARIs, excludes in-release blockers, paginates cursors with cycle guard, and normalizes readiness', async () => {
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi
        .fn()
        .mockResolvedValueOnce({
          state: 'available',
          collectedAt,
          data: {
            jiraWorkItemHierarchy: {
              pageInfo: { hasNextPage: true, endCursor: 'c-1' },
              edges: [
                makeNode('102', 'PAY-2', 'new', 'To Do'),
                makeNode('901', 'PLAT-1', 'done', 'Done'),
              ],
            },
          },
        })
        .mockResolvedValueOnce({
          state: 'available',
          collectedAt,
          data: {
            jiraWorkItemHierarchy: {
              pageInfo: { hasNextPage: true, endCursor: 'c-1' },
              edges: [makeNode('902', 'PLAT-2', 'indeterminate', 'In Progress')],
            },
          },
        })
        .mockResolvedValueOnce({
          state: 'available',
          collectedAt,
          data: {
            jiraWorkItemHierarchy: {
              pageInfo: { hasNextPage: false },
              edges: [],
            },
          },
        }),
    };

    const pay1 = makeIssue('101', 'PAY-1', [
      { id: '102', key: 'PAY-2' },
      { id: '901', key: 'PLAT-1' },
      { id: '902', key: 'PLAT-2' },
    ]);
    const pay2 = makeIssue('102', 'PAY-2');
    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      [pay1, pay2],
      cloudId,
      false,
    );

    expect(result.state).toBe('completed');
    if (result.state !== 'completed') return;
    expect(reader.queryHierarchy).toHaveBeenCalledTimes(3);
    expect(vi.mocked(reader.queryHierarchy).mock.calls[0]?.[0]).toEqual({
      issueAri: `ari:cloud:jira:${cloudId}:issue/101`,
      first: 25,
      after: undefined,
    });
    expect(vi.mocked(reader.queryHierarchy).mock.calls[1]?.[0]).toEqual({
      issueAri: `ari:cloud:jira:${cloudId}:issue/101`,
      first: 25,
      after: 'c-1',
    });

    expect(result.dependencyStates.map((item) => item.targetIssueId)).toEqual(['901', '902']);
    expect(result.dependencyStates[0]).toMatchObject({
      state: 'collected',
      targetKey: 'PLAT-1',
      readiness: 'ready',
    });
    expect(result.dependencyStates[1]).toMatchObject({
      state: 'collected',
      targetKey: 'PLAT-2',
      readiness: 'not-ready',
    });
  });

  it('caps unique cross-release dependencies at TEAMWORK_GRAPH_DEPENDENCY_CAP and marks excess as limit-reached', async () => {
    const edges = Array.from({ length: TEAMWORK_GRAPH_DEPENDENCY_CAP + 3 }, (_, idx) =>
      makeNode(String(900 + idx), `EXT-${idx + 1}`, 'indeterminate', 'In Progress'),
    );
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi.fn().mockResolvedValue({
        state: 'available',
        collectedAt,
        data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges } },
      }),
    };

    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      [makeIssue('101', 'PAY-1', [{ id: '900', key: 'EXT-1' }])],
      cloudId,
      false,
    );

    expect(result.state).toBe('completed');
    if (result.state !== 'completed') return;
    expect(result.cappedCount).toBe(3);
    expect(result.dependencyStates.filter((entry) => entry.state === 'collected')).toHaveLength(
      TEAMWORK_GRAPH_DEPENDENCY_CAP,
    );
    expect(
      result.dependencyStates.filter(
        (entry) => entry.state === 'not-collected' && entry.reason === 'limit-reached',
      ),
    ).toHaveLength(3);

    const source = toTeamworkGraphSourceResult(result);
    expect(source.state).toBe('partial');
  });

  it('bounds total graph requests at TEAMWORK_GRAPH_MAX_REQUESTS', async () => {
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi.fn().mockResolvedValue({
        state: 'available',
        collectedAt,
        data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges: [] } },
      }),
    };
    const issues = Array.from({ length: TEAMWORK_GRAPH_MAX_REQUESTS + 5 }, (_, idx) =>
      makeIssue(String(100 + idx), `PAY-${idx + 1}`),
    );
    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      issues,
      cloudId,
      false,
    );

    expect(result.state).toBe('completed');
    if (result.state !== 'completed') return;
    expect(result.fetchedRequests).toBe(TEAMWORK_GRAPH_MAX_REQUESTS);
    expect(reader.queryHierarchy).toHaveBeenCalledTimes(TEAMWORK_GRAPH_MAX_REQUESTS);
  });

  it('marks Jira-hinted external blockers absent from graph responses as omitted-or-inaccessible', async () => {
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi.fn().mockResolvedValue({
        state: 'available',
        collectedAt,
        data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges: [] } },
      }),
    };
    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      [makeIssue('101', 'PAY-1', [{ id: '999', key: 'SEC-9' }])],
      cloudId,
      false,
    );

    expect(result.state).toBe('completed');
    if (result.state !== 'completed') return;
    expect(result.dependencyStates).toEqual([
      expect.objectContaining({
        state: 'unavailable',
        targetIssueId: '999',
        targetKey: 'SEC-9',
        reason: 'omitted-or-inaccessible',
      }),
    ]);

    const source = toTeamworkGraphSourceResult(result);
    expect(source.state).toBe('partial');
  });

  it('stops early on fatal denied/auth/rate-limit errors and surfaces denied or error SourceResult when nothing succeeded', async () => {
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi.fn().mockResolvedValue({
        state: 'denied',
        reason: 'access-denied',
        attemptedAt: collectedAt,
      }),
    };
    const issues = [
      makeIssue('101', 'PAY-1', [{ id: '901', key: 'EXT-1' }]),
      makeIssue('102', 'PAY-2', [{ id: '902', key: 'EXT-2' }]),
    ];

    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      issues,
      cloudId,
      false,
    );
    expect(reader.queryHierarchy).toHaveBeenCalledTimes(1);
    const source = toTeamworkGraphSourceResult(result);
    expect(source).toEqual({
      state: 'denied',
      code: 'access-denied',
      attemptedAt: expect.any(String),
    });
  });

  it('returns cloud-id-unavailable when backend cloudId is missing or invalid', async () => {
    const reader: TeamworkGraphReader = { queryHierarchy: vi.fn() };
    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      [makeIssue('101', 'PAY-1')],
      'bad',
      false,
    );
    expect(result).toMatchObject({ state: 'cloud-id-unavailable' });
    expect(reader.queryHierarchy).not.toHaveBeenCalled();
    expect(toTeamworkGraphSourceResult(result)).toMatchObject({
      state: 'error',
      code: 'cloud-id-unavailable',
    });
  });

  it('groups source query failures without 1-to-N failed-target fan-out and preserves cap accounting', async () => {
    const hints12 = Array.from({ length: TEAMWORK_GRAPH_DEPENDENCY_CAP + 2 }, (_, idx) => ({
      id: String(900 + idx),
      key: `EXT-${idx + 1}`,
    }));
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi
        .fn()
        .mockResolvedValueOnce({
          state: 'failed',
          reason: 'graphql-error',
          attemptedAt: collectedAt,
        })
        .mockResolvedValueOnce({
          state: 'available',
          collectedAt,
          data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges: [] } },
        }),
    };

    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      [makeIssue('101', 'PAY-122', hints12), makeIssue('102', 'PAY-123')],
      cloudId,
      false,
    );
    expect(result.state).toBe('completed');
    if (result.state !== 'completed') return;

    expect(result.sourceFailures).toEqual([
      expect.objectContaining({
        issueId: '101',
        issueKey: 'PAY-122',
        state: 'failed',
        reason: 'graphql-error',
      }),
    ]);
    expect(result.cappedCount).toBe(2);
    expect(result.dependencyStates.filter((entry) => entry.state === 'failed')).toHaveLength(0);
    expect(
      result.dependencyStates.filter(
        (entry) => entry.state === 'not-collected' && entry.reason === 'source-query-failed',
      ),
    ).toHaveLength(TEAMWORK_GRAPH_DEPENDENCY_CAP);
    expect(
      result.dependencyStates.filter(
        (entry) => entry.state === 'not-collected' && entry.reason === 'limit-reached',
      ),
    ).toHaveLength(2);

    const source = toTeamworkGraphSourceResult(result);
    expect(source.state).toBe('partial');
  });

  it('isolates field-level partial GraphQL errors by keeping valid edge nodes and marking missing hinted sibling failed', async () => {
    const reader: TeamworkGraphReader = {
      queryHierarchy: vi.fn().mockResolvedValue({
        state: 'available',
        collectedAt,
        partialErrors: 1,
        data: {
          jiraWorkItemHierarchy: {
            pageInfo: { hasNextPage: false },
            edges: [makeNode('901', 'PLAT-1', 'indeterminate', 'In Progress'), null],
          },
        },
      }),
    };

    const result = await new TeamworkGraphCollector(reader).collectForRelease(
      [
        makeIssue('101', 'PAY-1', [
          { id: '901', key: 'PLAT-1' },
          { id: '902', key: 'SEC-2' },
        ]),
      ],
      cloudId,
      false,
    );

    expect(result.state).toBe('completed');
    if (result.state !== 'completed') return;
    expect(result.partialErrorCount).toBe(1);
    expect(result.dependencyStates).toContainEqual(
      expect.objectContaining({
        state: 'collected',
        targetIssueId: '901',
        targetKey: 'PLAT-1',
        readiness: 'not-ready',
      }),
    );
    expect(result.dependencyStates).toContainEqual(
      expect.objectContaining({
        state: 'failed',
        targetIssueId: '902',
        targetKey: 'SEC-2',
        reason: 'graphql-error',
      }),
    );

    const source = toTeamworkGraphSourceResult(result);
    expect(source.state).toBe('partial');
  });
});
