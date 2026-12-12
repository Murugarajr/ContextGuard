import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEPENDENCY_READINESS_OPERATION_NAME,
  DEPENDENCY_READINESS_QUERY,
  teamworkGraphReader,
} from '../../src/backend/collectors/teamworkGraph.client';

const { requestTeamworkGraph, asUser, asApp } = vi.hoisted(() => {
  const requestTeamworkGraph = vi.fn();
  return {
    requestTeamworkGraph,
    asUser: vi.fn(() => ({ requestTeamworkGraph })),
    asApp: vi.fn(),
  };
});

vi.mock('@forge/api', () => ({
  default: { asUser, asApp },
}));

const response = (
  status = 200,
  body = JSON.stringify({ data: { jiraWorkItemHierarchy: { edges: [] } } }),
) => ({
  ok: status >= 200 && status < 300,
  status,
  text: vi.fn().mockResolvedValue(body),
});

beforeEach(() => {
  vi.clearAllMocks();
  requestTeamworkGraph.mockReset();
});

describe('Teamwork Graph invoking-user transport', () => {
  it('executes the fixed curated query via api.asUser().requestTeamworkGraph with operationName', async () => {
    requestTeamworkGraph.mockResolvedValue(response());
    const result = await teamworkGraphReader.queryHierarchy({
      issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
      first: 25,
      after: 'cursor-1',
    });

    expect(result).toMatchObject({
      state: 'available',
      data: { jiraWorkItemHierarchy: { edges: [] } },
      collectedAt: expect.any(String),
    });
    expect(asUser).toHaveBeenCalledTimes(1);
    expect(asApp).not.toHaveBeenCalled();
    expect(DEPENDENCY_READINESS_OPERATION_NAME).toBe('contextguard_dependencyReadiness');
    expect(DEPENDENCY_READINESS_QUERY).toContain(
      'jiraWorkItemHierarchy(id: $id, kinds: [BLOCKED_BY], first: $first, after: $after)',
    );
    expect(DEPENDENCY_READINESS_QUERY).not.toMatch(/edges\s*\{\s*cursor/);
    expect(requestTeamworkGraph).toHaveBeenCalledWith(
      DEPENDENCY_READINESS_QUERY,
      {
        id: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 25,
        after: 'cursor-1',
      },
      'contextguard_dependencyReadiness',
    );
  });

  it('rejects malformed Jira issue ARIs, out-of-range page sizes, and invalid cursors', async () => {
    await expect(
      teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:confluence:site-cloud-1234:page/123',
        first: 10,
      }),
    ).rejects.toThrow('Invalid Jira issue ARI');
    await expect(
      teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/0',
        first: 10,
      }),
    ).rejects.toThrow('Invalid Jira issue ARI');
    await expect(
      teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 26,
      }),
    ).rejects.toThrow('Invalid Teamwork Graph page size');
    expect(requestTeamworkGraph).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'unavailable', 'authentication-required'],
    [403, 'denied', 'access-denied'],
    [429, 'unavailable', 'rate-limited'],
    [500, 'failed', 'upstream-error'],
  ])(
    'maps HTTP %s neutrally without reading error response bodies',
    async (status, state, reason) => {
      const res = response(Number(status), 'secret body');
      requestTeamworkGraph.mockResolvedValue(res);

      expect(
        await teamworkGraphReader.queryHierarchy({
          issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
          first: 10,
        }),
      ).toMatchObject({ state, reason, attemptedAt: expect.any(String) });
      expect(res.text).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['NEEDS_AUTHENTICATION_ERR', 'unavailable', 'authentication-required'],
    ['REQUEST_EGRESS_ALLOWLIST_ERR', 'unavailable', 'request-not-allowed'],
    ['Error', 'failed', 'upstream-error'],
  ])('maps SDK error %s safely', async (name, state, reason) => {
    requestTeamworkGraph.mockRejectedValue(Object.assign(new Error('opaque'), { name }));
    expect(
      await teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 10,
      }),
    ).toMatchObject({ state, reason });
  });

  it.each([
    ['oversized response', 'x'.repeat(1_000_001), 'response-limit'],
    ['malformed JSON', '{not-json', 'malformed'],
    ['non-object data', JSON.stringify({ data: ['bad'] }), 'malformed'],
    [
      'GraphQL errors',
      JSON.stringify({ data: null, errors: [{ message: 'Denied' }] }),
      'graphql-error',
    ],
  ])('bounds GraphQL parsing (%s)', async (_label, body, reason) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      requestTeamworkGraph.mockResolvedValue(response(200, body));
      expect(
        await teamworkGraphReader.queryHierarchy({
          issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
          first: 10,
        }),
      ).toMatchObject({ state: 'failed', reason });
    } finally {
      log.mockRestore();
    }
  });

  it('logs sanitized GraphQL diagnostics without sensitive messages or payloads and rejects null-bubbled edges', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      requestTeamworkGraph.mockResolvedValue(
        response(
          200,
          JSON.stringify({
            errors: [
              {
                message: 'Sensitive issue summary: SECRET_PAYLOAD and user@example.com',
                path: ['jiraWorkItemHierarchy', 'edges', 0, 'cursor'],
                extensions: {
                  classification: 'NullValueInNonNullableField',
                  code: 'GRAPH_FIELD_ERROR',
                  secretToken: 'should-not-log',
                },
              },
            ],
            data: { jiraWorkItemHierarchy: { edges: [null] } },
          }),
        ),
      );

      const res = await teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 10,
      });
      expect(res).toMatchObject({ state: 'failed', reason: 'graphql-error' });
      expect(log).toHaveBeenCalledTimes(1);
      const logged = String(log.mock.calls[0]?.[0]);
      expect(logged).not.toContain('SECRET_PAYLOAD');
      expect(logged).not.toContain('user@example.com');
      expect(logged).not.toContain('should-not-log');
      expect(JSON.parse(logged)).toMatchObject({
        event: 'teamwork_graph_graphql_error',
        operation: 'contextguard_dependencyReadiness',
        status: 200,
        errorCount: 1,
        hasUsableData: false,
        errors: [
          {
            path: ['jiraWorkItemHierarchy', 'edges', 0, 'cursor'],
            classification: 'NullValueInNonNullableField',
            code: 'GRAPH_FIELD_ERROR',
          },
        ],
      });
    } finally {
      log.mockRestore();
    }
  });

  it('retains partial GraphQL hierarchy data when at least one edge node is usable', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      requestTeamworkGraph.mockResolvedValue(
        response(
          200,
          JSON.stringify({
            errors: [
              {
                message: 'Transient subfield error',
                path: ['jiraWorkItemHierarchy', 'edges', 1, 'node', 'resolvedAt'],
                extensions: { classification: 'DataFetchingException' },
              },
            ],
            data: {
              jiraWorkItemHierarchy: {
                pageInfo: { hasNextPage: false },
                edges: [
                  {
                    node: {
                      __typename: 'JiraWorkItem',
                      id: 'ari:cloud:jira:site-cloud-1234:issue/901',
                      key: 'PLAT-9',
                      issueId: '901',
                      status: {
                        name: 'In Progress',
                        statusCategory: { key: 'indeterminate', name: 'In Progress' },
                      },
                    },
                  },
                  null,
                ],
              },
            },
          }),
        ),
      );

      const res = await teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 10,
      });
      expect(res).toMatchObject({
        state: 'available',
        partialErrors: 1,
        data: { jiraWorkItemHierarchy: { edges: expect.any(Array) } },
      });
      expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
        event: 'teamwork_graph_graphql_error',
        hasUsableData: true,
        errorCount: 1,
      });
    } finally {
      log.mockRestore();
    }
  });

  it.each([
    ['an error', { errors: [{ extensions: { request_id: 'req-1' } }] }, {}, 'req-1'],
    ['the gateway', { errors: [{}], extensions: { gateway: { request_id: 'gw-1' } } }, {}, 'gw-1'],
    ['a header', { errors: [{}] }, { 'atl-traceid': 'trace-1' }, 'trace-1'],
    ['nowhere', { errors: [{}] }, {}, undefined],
    ['an unsafe value', { errors: [{ extensions: { request_id: 'a b@c' } }] }, {}, undefined],
  ])('logs the Atlassian request ID from %s', async (_label, body, headers, expected) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      requestTeamworkGraph.mockResolvedValue({
        ...response(200, JSON.stringify({ data: null, ...body })),
        headers: new Headers(headers as Record<string, string>),
      });
      await teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 10,
      });
      expect(JSON.parse(String(log.mock.calls[0]?.[0])).requestId).toBe(expected);
    } finally {
      log.mockRestore();
    }
  });
});
