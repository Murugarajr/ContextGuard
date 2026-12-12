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
  | TeamworkGraphFailure
  | { state: 'available'; data: unknown; collectedAt: string; partialErrors?: number };

export interface TeamworkGraphReader {
  queryHierarchy(input: {
    issueAri: string;
    first: number;
    after?: string;
  }): Promise<TeamworkGraphRead>;
}

const JIRA_ISSUE_ARI = /^ari:cloud:jira:[a-zA-Z0-9-]{8,128}:issue\/[1-9]\d{0,19}$/;
const SAFE_TOKEN = /^[A-Za-z0-9_.:-]{1,64}$/;
const MAX_DIAGNOSTIC_ERRORS = 5;
const MAX_PATH_SEGMENTS = 16;

type SanitizedGraphqlError = {
  path?: Array<string | number>;
  classification?: string;
  code?: string;
  errorType?: string;
  errorSource?: string;
  statusCode?: number;
};

const safeToken = (value: unknown): string | undefined =>
  typeof value === 'string' && SAFE_TOKEN.test(value.trim()) ? value.trim() : undefined;

const safeObject = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/**
 * Extracts only structural paths and non-sensitive extension codes from GraphQL errors.
 * Never logs free-text error messages, issue summaries, user identities, tokens, or payloads.
 */
function sanitizeGraphqlErrors(rawErrors: readonly unknown[]): SanitizedGraphqlError[] {
  const sanitized: SanitizedGraphqlError[] = [];
  for (const item of rawErrors.slice(0, MAX_DIAGNOSTIC_ERRORS)) {
    const err = safeObject(item);
    if (!err) continue;
    const entry: SanitizedGraphqlError = {};

    if (Array.isArray(err.path)) {
      const path: Array<string | number> = [];
      for (const segment of err.path.slice(0, MAX_PATH_SEGMENTS)) {
        if (typeof segment === 'number' && Number.isSafeInteger(segment) && segment >= 0) {
          path.push(segment);
        } else {
          const token = safeToken(segment);
          if (token) path.push(token);
        }
      }
      if (path.length > 0) entry.path = path;
    }

    const extensions = safeObject(err.extensions);
    if (extensions) {
      const classification = safeToken(extensions.classification);
      const code = safeToken(extensions.code);
      const errorType = safeToken(extensions.errorType);
      const errorSource = safeToken(extensions.errorSource);
      if (classification) entry.classification = classification;
      if (code) entry.code = code;
      if (errorType) entry.errorType = errorType;
      if (errorSource) entry.errorSource = errorSource;
      if (
        typeof extensions.statusCode === 'number' &&
        Number.isSafeInteger(extensions.statusCode)
      ) {
        entry.statusCode = extensions.statusCode;
      }
    }

    sanitized.push(entry);
  }
  return sanitized;
}

function hasUsableHierarchyData(data: unknown): boolean {
  const root = safeObject(data);
  const hierarchy = safeObject(root?.jiraWorkItemHierarchy);
  if (!hierarchy || !Array.isArray(hierarchy.edges)) return false;
  return hierarchy.edges.some((rawEdge) => Boolean(safeObject(safeObject(rawEdge)?.node)));
}

/** Finds Atlassian's request ID, which their support needs to trace a failure. */
function requestIdFrom(
  response: { headers?: { get(name: string): string | null } },
  body?: Record<string, unknown>,
): string | undefined {
  const errors = Array.isArray(body?.errors) ? body.errors : [];
  const gateway = safeObject(safeObject(body?.extensions)?.gateway);
  return [
    ...errors.map((error) => safeObject(safeObject(error)?.extensions)?.request_id),
    gateway?.request_id,
    response.headers?.get('atl-request-id'),
    response.headers?.get('x-request-id'),
    response.headers?.get('atl-traceid'),
  ]
    .map(safeToken)
    .find((id) => id !== undefined);
}

const logDiagnostic = (payload: Record<string, unknown>) => {
  console.error(JSON.stringify(payload));
};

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
        const mapped =
          response.status === 401
            ? failure('unavailable', 'authentication-required')
            : response.status === 403
              ? failure('denied', 'access-denied')
              : response.status === 429
                ? failure('unavailable', 'rate-limited')
                : failure('failed', 'upstream-error');
        logDiagnostic({
          event: 'teamwork_graph_http_error',
          operation: DEPENDENCY_READINESS_OPERATION_NAME,
          status: response.status,
          reason: mapped.reason,
          requestId: requestIdFrom(response),
        });
        return mapped;
      }

      const text = await response.text();
      if (text.length > 1_000_000) {
        logDiagnostic({
          event: 'teamwork_graph_response_error',
          operation: DEPENDENCY_READINESS_OPERATION_NAME,
          reason: 'response-limit',
        });
        return failure('failed', 'response-limit');
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        logDiagnostic({
          event: 'teamwork_graph_response_error',
          operation: DEPENDENCY_READINESS_OPERATION_NAME,
          reason: 'malformed',
        });
        return failure('failed', 'malformed');
      }

      const parsedObj = safeObject(parsed);
      const data = safeObject(parsedObj?.data);
      const rawErrors = Array.isArray(parsedObj?.errors) ? parsedObj.errors : [];

      if (rawErrors.length > 0) {
        const usableData = hasUsableHierarchyData(data);
        logDiagnostic({
          event: 'teamwork_graph_graphql_error',
          operation: DEPENDENCY_READINESS_OPERATION_NAME,
          status: response.status,
          requestId: requestIdFrom(response, parsedObj),
          errorCount: rawErrors.length,
          hasUsableData: usableData,
          errors: sanitizeGraphqlErrors(rawErrors),
        });
        if (!usableData || !data) {
          return failure('failed', 'graphql-error');
        }
        return {
          state: 'available',
          data,
          collectedAt: new Date().toISOString(),
          partialErrors: rawErrors.length,
        };
      }

      if (!data) {
        logDiagnostic({
          event: 'teamwork_graph_response_error',
          operation: DEPENDENCY_READINESS_OPERATION_NAME,
          reason: 'malformed',
        });
        return failure('failed', 'malformed');
      }

      return { state: 'available', data, collectedAt: new Date().toISOString() };
    } catch (error) {
      const reason =
        error instanceof Error && error.name === 'NEEDS_AUTHENTICATION_ERR'
          ? 'authentication-required'
          : error instanceof Error && error.name === 'REQUEST_EGRESS_ALLOWLIST_ERR'
            ? 'request-not-allowed'
            : 'upstream-error';
      logDiagnostic({
        event: 'teamwork_graph_sdk_error',
        operation: DEPENDENCY_READINESS_OPERATION_NAME,
        errorName: safeToken(error instanceof Error ? error.name : undefined) ?? 'Error',
        reason,
      });
      return reason === 'upstream-error'
        ? failure('failed', reason)
        : failure('unavailable', reason);
    }
  },
};
