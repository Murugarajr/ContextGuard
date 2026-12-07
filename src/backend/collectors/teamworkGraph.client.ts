import api from '@forge/api';
import { TEAMWORK_GRAPH_PAGE_SIZE, type TeamworkGraphFailure } from '../../shared/types/dependency';
import { cursor as validateCursor } from '../utils/validation';

export const DEPENDENCY_READINESS_OPERATION_NAME = 'contextguard_dependencyReadiness';

export const DEPENDENCY_READINESS_QUERY = `query ${DEPENDENCY_READINESS_OPERATION_NAME}($id: ID!, $first: Int, $after: String) {
  jiraWorkItemHierarchy(id: $id, kinds: [BLOCKED_BY], first: $first, after: $after) {
    pageInfo {
      hasNextPage
      endCursor
    }
    edges {
      cursor
      node {
        __typename
        ... on JiraWorkItem {
          id
          key
          summary
          issueId
          webUrl
          resolvedAt
          status {
            name
            statusCategory {
              key
              name
            }
          }
        }
      }
    }
  }
}`;

export type TeamworkGraphRead =
  TeamworkGraphFailure | { state: 'available'; data: unknown; collectedAt: string };

export interface TeamworkGraphReader {
  queryHierarchy(input: {
    issueAri: string;
    first: number;
    after?: string;
  }): Promise<TeamworkGraphRead>;
}

const JIRA_ISSUE_ARI = /^ari:cloud:jira:[a-zA-Z0-9-]{8,128}:issue\/[1-9]\d{0,19}$/;

const failure = (
  state: TeamworkGraphFailure['state'],
  reason: TeamworkGraphFailure['reason'],
): TeamworkGraphFailure => ({ state, reason, attemptedAt: new Date().toISOString() });

/** Executes fixed, user-scoped Teamwork Graph curated queries only. Never accepts frontend query strings or ARIs. */
export const teamworkGraphReader: TeamworkGraphReader = {
  async queryHierarchy(input) {
    if (!JIRA_ISSUE_ARI.test(input.issueAri)) {
      throw new Error('Invalid Jira issue ARI');
    }
    if (
      !Number.isSafeInteger(input.first) ||
      input.first < 1 ||
      input.first > TEAMWORK_GRAPH_PAGE_SIZE
    ) {
      throw new Error('Invalid Teamwork Graph page size');
    }
    validateCursor(input.after);

    const variables = {
      id: input.issueAri,
      first: input.first,
      ...(input.after !== undefined ? { after: input.after } : {}),
    };

    try {
      const response = await api
        .asUser()
        .requestTeamworkGraph(
          DEPENDENCY_READINESS_QUERY,
          variables,
          DEPENDENCY_READINESS_OPERATION_NAME,
        );
      if (!response.ok) {
        if (response.status === 401) return failure('unavailable', 'authentication-required');
        if (response.status === 403) return failure('denied', 'access-denied');
        if (response.status === 429) return failure('unavailable', 'rate-limited');
        return failure('failed', 'upstream-error');
      }

      const text = await response.text();
      if (text.length > 1_000_000) return failure('failed', 'response-limit');
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        return failure('failed', 'malformed');
      }

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        ('errors' in parsed &&
          Array.isArray((parsed as { errors?: unknown }).errors) &&
          (parsed as { errors: unknown[] }).errors.length > 0)
      ) {
        return failure('failed', 'graphql-error');
      }

      const data = (parsed as { data?: unknown }).data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return failure('failed', 'malformed');
      }

      return { state: 'available', data, collectedAt: new Date().toISOString() };
    } catch (error) {
      if (error instanceof Error && error.name === 'NEEDS_AUTHENTICATION_ERR') {
        return failure('unavailable', 'authentication-required');
      }
      if (error instanceof Error && error.name === 'REQUEST_EGRESS_ALLOWLIST_ERR') {
        return failure('unavailable', 'request-not-allowed');
      }
      return failure('failed', 'upstream-error');
    }
  },
};
