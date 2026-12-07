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
    requestTeamworkGraph.mockResolvedValue(response(200, body));
    expect(
      await teamworkGraphReader.queryHierarchy({
        issueAri: 'ari:cloud:jira:site-cloud-1234:issue/101',
        first: 10,
      }),
    ).toMatchObject({ state: 'failed', reason });
  });
});
