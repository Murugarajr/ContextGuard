export const TEAMWORK_GRAPH_DEPENDENCY_CAP = 10;
export const TEAMWORK_GRAPH_MAX_REQUESTS = 15;
/** Forge stops a panel request at 25 s. Leaves time for the Jira read before and the reply after. */
export const TEAMWORK_GRAPH_TIME_LIMIT_MS = 15_000;
export const TEAMWORK_GRAPH_PAGE_SIZE = 25;
export const MAX_JIRA_PAGES_FOR_DEPENDENCIES = 2;

export type TeamworkGraphFailureReason =
  | 'cloud-id-unavailable'
  | 'authentication-required'
  | 'access-denied'
  | 'rate-limited'
  | 'request-not-allowed'
  | 'upstream-error'
  | 'graphql-error'
  | 'response-limit'
  | 'malformed';

export type TeamworkGraphFailure = {
  state: 'unavailable' | 'denied' | 'failed';
  reason: TeamworkGraphFailureReason;
  attemptedAt: string;
};

export type DependencySourceIssueRef = {
  issueId: string;
  issueKey: string;
  issueUrl: string;
  collectedAt: string;
};

export type SourceIssueFailure = {
  issueId: string;
  issueKey: string;
  issueUrl: string;
  state: 'unavailable' | 'denied' | 'failed';
  reason: TeamworkGraphFailureReason;
  attemptedAt: string;
};

export type AggregatedDependencyState =
  | {
      state: 'collected';
      targetIssueId: string;
      targetAri: string;
      targetKey: string;
      summary: string;
      title: string;
      webUrl: string;
      relationshipBasis: 'BLOCKED_BY';
      /** Set when Teamwork Graph failed and the status came from Jira's own issue link instead. */
      readFrom?: 'jira-issue-link';
      statusName?: string;
      statusCategoryKey?: string;
      resolvedAt?: string;
      readiness: 'ready' | 'not-ready' | 'unavailable';
      readinessReason: 'missing' | 'malformed';
      referencedBy: DependencySourceIssueRef[];
      collectedAt: string;
    }
  | {
      state: 'not-collected';
      targetIssueId: string;
      targetKey?: string;
      referencedBy: DependencySourceIssueRef[];
      reason:
        | 'limit-reached'
        | 'authentication-required'
        | 'access-denied'
        | 'rate-limited'
        | 'source-query-failed';
      sourceFailureReason?: TeamworkGraphFailureReason;
    }
  | {
      state: 'unavailable' | 'denied' | 'failed';
      targetIssueId: string;
      targetKey?: string;
      referencedBy: DependencySourceIssueRef[];
      reason: TeamworkGraphFailureReason | 'omitted-or-inaccessible';
      attemptedAt: string;
    };

export type ReleaseDependencyResult =
  | {
      state: 'cloud-id-unavailable';
      attemptedAt: string;
    }
  | {
      state: 'completed';
      collectedAt: string;
      totalTargetsDiscovered: number;
      fetchedRequests: number;
      cappedCount: number;
      dependencyStates: AggregatedDependencyState[];
      jiraHasMore: boolean;
      sourceFailures?: SourceIssueFailure[];
      partialErrorCount?: number;
      /** Release issues whose dependencies were not fully read because a limit was reached. */
      uncheckedIssueCount?: number;
      fatalFailure?: {
        state: 'unavailable' | 'denied' | 'failed';
        reason: TeamworkGraphFailureReason;
      };
    };
