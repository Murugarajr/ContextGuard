import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { TeamworkGraphReader } from '../../src/backend/collectors/teamworkGraph.client';
import {
  TEAMWORK_GRAPH_RETRY_PAUSE_MS,
  TeamworkGraphCollector,
} from '../../src/backend/collectors/teamworkGraph.collector';
import {
  assembleReleaseContext,
  toTeamworkGraphSourceResult,
} from '../../src/shared/context/releaseContext';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import {
  TEAMWORK_GRAPH_DEPENDENCY_CAP,
  TEAMWORK_GRAPH_MAX_REQUESTS,
  TEAMWORK_GRAPH_TIME_LIMIT_MS,
  type TeamworkGraphFailureReason,
} from '../../src/shared/types/dependency';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

const collectedAt = '2026-12-07T12:00:00.000Z';
const cloudId = 'cloud-12345678';
const noPause = async () => undefined;

let log: MockInstance<typeof console.log>;
beforeEach(() => {
  log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
});
afterEach(() => {
  log.mockRestore();
});

type LinkedIssue = { id: string; key: string; summary?: string; status?: unknown };

function makeIssue(id: string, key: string, extLinks: LinkedIssue[] = []) {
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
          inwardIssue: {
            id: target.id,
            key: target.key,
            fields: { summary: target.summary, status: target.status },
          },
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
    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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

    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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
    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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
    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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

    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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
    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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

    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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

    const result = await new TeamworkGraphCollector(reader, noPause).collectForRelease(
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

describe('TeamworkGraphCollector retry', () => {
  const failed = (reason: TeamworkGraphFailureReason = 'graphql-error') => ({
    state: 'failed' as const,
    reason,
    attemptedAt: collectedAt,
  });
  const answer = (...edges: unknown[]) => ({
    state: 'available' as const,
    collectedAt,
    data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges } },
  });
  const issues = (count: number) =>
    Array.from({ length: count }, (_, i) => makeIssue(String(100 + i), `PAY-${i + 1}`));
  async function collect(
    reads: Awaited<ReturnType<TeamworkGraphReader['queryHierarchy']>>[],
    release: ReturnType<typeof makeIssue>[],
    maxRequests?: number,
  ) {
    const queryHierarchy = vi.fn<TeamworkGraphReader['queryHierarchy']>();
    for (const read of reads) queryHierarchy.mockResolvedValueOnce(read);
    queryHierarchy.mockResolvedValue(answer());
    const pause = vi.fn(noPause);
    const result = await new TeamworkGraphCollector({ queryHierarchy }, pause).collectForRelease(
      release,
      cloudId,
      false,
      { maxRequests },
    );
    if (result.state !== 'completed') throw new Error(result.state);
    const logs = log.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);
    return { result, source: toTeamworkGraphSourceResult(result), queryHierarchy, pause, logs };
  }

  it('recovers a failed query, keeps its dependency and reports complete coverage', async () => {
    const { result, source, queryHierarchy, pause, logs } = await collect(
      [failed(), answer(makeNode('901', 'PLAT-9', 'indeterminate'))],
      issues(2),
    );
    expect(queryHierarchy).toHaveBeenCalledTimes(3);
    expect(queryHierarchy.mock.calls[1]).toEqual(queryHierarchy.mock.calls[0]);
    expect(pause.mock.calls).toEqual([[TEAMWORK_GRAPH_RETRY_PAUSE_MS]]);
    expect(result.fetchedRequests).toBe(3);
    expect(result.sourceFailures).toBeUndefined();
    expect(result.dependencyStates).toEqual([
      expect.objectContaining({ state: 'collected', targetKey: 'PLAT-9', readiness: 'not-ready' }),
    ]);
    expect(source.state).toBe('available');
    expect(logs).toEqual([
      { event: 'teamwork_graph_retry', query: 1, reason: 'graphql-error', outcome: 'recovered' },
    ]);
  });

  it('retries once only, then discloses the failure and reads the other issues', async () => {
    const { result, source, queryHierarchy, logs } = await collect(
      [answer(), failed('upstream-error'), failed()],
      issues(3),
    );
    expect(queryHierarchy).toHaveBeenCalledTimes(4);
    expect(result.sourceFailures).toEqual([
      expect.objectContaining({ issueKey: 'PAY-2', reason: 'graphql-error' }),
    ]);
    expect(source.state).toBe('partial');
    expect(logs).toEqual([
      {
        event: 'teamwork_graph_retry',
        query: 2,
        reason: 'upstream-error',
        outcome: 'failed',
        retryReason: 'graphql-error',
      },
    ]);
    expect(String(log.mock.calls)).not.toMatch(/PAY|cloud-/);
  });

  it.each<TeamworkGraphFailureReason>([
    'authentication-required',
    'access-denied',
    'rate-limited',
    'request-not-allowed',
    'response-limit',
    'malformed',
  ])('does not retry %s', async (reason) => {
    const { queryHierarchy, pause, logs } = await collect([failed(reason)], issues(1));
    expect(queryHierarchy).toHaveBeenCalledTimes(1);
    expect(pause).not.toHaveBeenCalled();
    expect(logs).toEqual([]);
  });

  it('counts retries in the request limit and discloses the issue that lost its turn', async () => {
    const { result, source, queryHierarchy } = await collect(
      [failed()],
      issues(TEAMWORK_GRAPH_MAX_REQUESTS),
    );
    expect(queryHierarchy).toHaveBeenCalledTimes(TEAMWORK_GRAPH_MAX_REQUESTS);
    expect(result.fetchedRequests).toBe(TEAMWORK_GRAPH_MAX_REQUESTS);
    expect(result.uncheckedIssueCount).toBe(1);
    expect(source.state).toBe('partial');
  });

  it('does not retry when no request is left', async () => {
    const { result, queryHierarchy, logs } = await collect([answer(), failed()], issues(2), 2);
    expect(queryHierarchy).toHaveBeenCalledTimes(2);
    expect(result.sourceFailures).toHaveLength(1);
    expect(logs).toEqual([expect.objectContaining({ query: 2, outcome: 'no-requests-left' })]);
  });

  it('never reports full coverage when a limit left issues or pages unread', async () => {
    const tooMany = await collect([], issues(TEAMWORK_GRAPH_MAX_REQUESTS + 5));
    expect(tooMany.result.uncheckedIssueCount).toBe(5);
    expect(tooMany.source.state).toBe('partial');
    const report = evaluateReleaseRisk(
      assembleReleaseContext(blockerContext, { teamworkGraph: tooMany.source }),
    );
    expect(report.unavailableSources.find((note) => note.source === 'teamworkGraph')?.message).toBe(
      'Dependencies of 5 release issues were not fully read.',
    );

    const morePages = {
      ...answer(),
      data: {
        jiraWorkItemHierarchy: { pageInfo: { hasNextPage: true, endCursor: 'next' }, edges: [] },
      },
    };
    const cutShort = await collect([morePages], issues(1), 1);
    expect(cutShort.result.uncheckedIssueCount).toBe(1);
    expect(cutShort.source.state).toBe('partial');
  });
});

describe('Jira issue links as a backup when Teamwork Graph breaks', () => {
  const status = (name: string, key: string) => ({ name, statusCategory: { key } });
  const fraud = {
    id: '901',
    key: 'PLAT-9',
    summary: 'Release the fraud service',
    status: status('To Do', 'new'),
  };
  const refuse = (reason: TeamworkGraphFailureReason) => ({
    state: 'failed' as const,
    reason,
    attemptedAt: collectedAt,
  });
  const answer = (...edges: unknown[]) => ({
    state: 'available' as const,
    collectedAt,
    data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges } },
  });
  async function collect(
    read: Awaited<ReturnType<TeamworkGraphReader['queryHierarchy']>>,
    issues: ReturnType<typeof makeIssue>[],
    bounds = {},
  ) {
    const result = await new TeamworkGraphCollector(
      { queryHierarchy: vi.fn().mockResolvedValue(read) },
      noPause,
    ).collectForRelease(issues, cloudId, false, bounds);
    if (result.state !== 'completed') throw new Error(result.state);
    const context = assembleReleaseContext(
      { ...blockerContext, issues },
      { teamworkGraph: toTeamworkGraphSourceResult(result) },
    );
    return { result, context, report: evaluateReleaseRisk(context) };
  }
  const dependencyFindings = (report: ReturnType<typeof evaluateReleaseRisk>) =>
    report.findings.filter((finding) => finding.type === 'dependency');

  it('scores the same 20 points, credits Jira and still discloses the failure', async () => {
    const issues = [makeIssue('101', 'PAY-1', [fraud]), makeIssue('102', 'PAY-2')];
    const { result, context, report } = await collect(refuse('graphql-error'), issues);
    const healthy = await collect(answer(makeNode('901', 'PLAT-9', 'new', 'To Do')), [issues[0]!]);

    expect(dependencyFindings(report)).toEqual([
      expect.objectContaining({
        id: 'dependency-not-ready:901',
        title: 'Dependency not ready: PLAT-9: Release the fraud service',
        explanation: 'PLAT-9 has Jira status "To Do" (not done) via BLOCKED_BY, blocking PAY-1.',
        scoreImpact: dependencyFindings(healthy.report)[0]?.scoreImpact,
        detectedAt: blockerIssue.collectedAt,
      }),
    ]);
    expect(dependencyFindings(report)[0]?.evidence[0]).toMatchObject({
      id: 'jira:901',
      source: 'jira',
      url: '/browse/PLAT-9',
    });
    expect(result.sourceFailures).toHaveLength(2);
    expect(context.sources.teamworkGraph.state).toBe('partial');
    expect(report.unavailableSources).toContainEqual(
      expect.objectContaining({
        source: 'teamworkGraph',
        state: 'partial',
        message: expect.stringContaining('1 dependency was read from Jira issue links instead'),
      }),
    );
    expect(context.relationships.filter((item) => item.targetId === '901')).toHaveLength(1);
    expect(log.mock.calls.map(([line]) => String(line))).toContain(
      '{"event":"dependency_status_from_jira","count":1}',
    );
    expect(String(log.mock.calls)).not.toMatch(/PLAT|PAY|fraud/);
  });

  it('treats a done blocker as ready', async () => {
    const { report } = await collect(refuse('upstream-error'), [
      makeIssue('101', 'PAY-1', [{ ...fraud, status: status('Done', 'done') }]),
    ]);
    expect(dependencyFindings(report)).toEqual([]);
    expect(report.notEvaluatedItems.filter((item) => item.scope.includes('PLAT-9'))).toEqual([]);
    expect(report.isPartialAssessment).toBe(true);
  });

  it.each([
    ['missing', undefined],
    ['without a category', { name: 'To Do' }],
    ['in an unknown category', status('Odd', 'undefined')],
  ])('never guesses when the linked status is %s', async (_, linked) => {
    const { result, report } = await collect(refuse('graphql-error'), [
      makeIssue('101', 'PAY-1', [{ ...fraud, status: linked }]),
    ]);
    expect(result.dependencyStates).toEqual([
      expect.objectContaining({ state: 'not-collected', reason: 'source-query-failed' }),
    ]);
    expect(dependencyFindings(report)).toEqual([]);
  });

  it.each<TeamworkGraphFailureReason>([
    'access-denied',
    'authentication-required',
    'request-not-allowed',
  ])('does not work around %s', async (reason) => {
    const { result, report } = await collect(refuse(reason), [makeIssue('101', 'PAY-1', [fraud])]);
    expect(result.dependencyStates.some((entry) => entry.state === 'collected')).toBe(false);
    expect(dependencyFindings(report)).toEqual([]);
  });

  it('keeps the Teamwork Graph answer when it works, including an omitted dependency', async () => {
    const issues = [makeIssue('101', 'PAY-1', [fraud])];
    const found = await collect(answer(makeNode('901', 'PLAT-9', 'done')), issues);
    expect(found.result.dependencyStates).toEqual([
      expect.objectContaining({ state: 'collected', readiness: 'ready' }),
    ]);
    expect(found.result.dependencyStates[0]).not.toHaveProperty('readFrom');
    const omitted = await collect(answer(), issues);
    expect(omitted.result.dependencyStates).toEqual([
      expect.objectContaining({ state: 'unavailable', reason: 'omitted-or-inaccessible' }),
    ]);
  });

  it('stays within the dependency limit and covers issues the failures left no requests for', async () => {
    const { result } = await collect(
      refuse('graphql-error'),
      [
        makeIssue('101', 'PAY-1', [fraud]),
        makeIssue('102', 'PAY-2', [{ ...fraud, id: '902', key: 'PLAT-10' }]),
        makeIssue('103', 'PAY-3', [{ ...fraud, id: '903', key: 'PLAT-11' }]),
      ],
      { cap: 2, maxRequests: 2 },
    );
    expect(result.dependencyStates.map((entry) => [entry.targetKey, entry.state])).toEqual([
      ['PLAT-9', 'collected'],
      ['PLAT-10', 'collected'],
      ['PLAT-11', 'not-collected'],
    ]);
    expect(result.cappedCount).toBe(1);
    expect(result.uncheckedIssueCount).toBe(2);
  });

  it('stops waiting for a hung Teamwork Graph in time to use Jira instead', async () => {
    vi.useFakeTimers();
    try {
      const queryHierarchy = vi.fn(() => new Promise<never>(() => undefined));
      const issues = [
        makeIssue('101', 'PAY-1', [fraud]),
        makeIssue('102', 'PAY-2', [{ ...fraud, id: '902', key: 'PLAT-10' }]),
      ];
      const pending = new TeamworkGraphCollector({ queryHierarchy }, noPause).collectForRelease(
        issues,
        cloudId,
        false,
      );
      await vi.advanceTimersByTimeAsync(TEAMWORK_GRAPH_TIME_LIMIT_MS);
      const result = await pending;
      if (result.state !== 'completed') throw new Error(result.state);
      expect(queryHierarchy).toHaveBeenCalledTimes(1);
      expect(result.dependencyStates).toEqual([
        expect.objectContaining({ targetKey: 'PLAT-9', readFrom: 'jira-issue-link' }),
        expect.objectContaining({ targetKey: 'PLAT-10', readFrom: 'jira-issue-link' }),
      ]);
      expect(result.uncheckedIssueCount).toBe(1);
      expect(toTeamworkGraphSourceResult(result).state).toBe('partial');
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
