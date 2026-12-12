import type { ReleaseIssue, ReleaseIssuesPage, ContextField } from './release';
import type { ConfluencePage, DecisionRecord, RequirementPage } from './decision';
import type { AggregatedConfluencePageState } from './confluence';
import type { AggregatedDependencyState, SourceIssueFailure } from './dependency';
import type { EvidenceLink } from './evidence';

export type JiraIssue = ReleaseIssue;
export type Person = {
  /** Internal observation ID unless a source account ID is available. */
  id: string;
  accountId?: string;
  displayName: ContextField<string>;
  active: ContextField<boolean>;
  evidence: EvidenceLink[];
};
export type Team = {
  id: string;
  name: string;
  memberIds: ContextField<string[]>;
  evidence: EvidenceLink[];
};
export type PullRequest = {
  id: string;
  repository: string;
  title: string;
  state: 'OPEN' | 'MERGED' | 'DECLINED';
  author: ContextField<Person>;
  reviewers: ContextField<Person[]>;
  approvals: ContextField<number>;
  linkedIssueKeys: string[];
  associationEvidence: EvidenceLink[];
  updatedAt: ContextField<string>;
  evidence: EvidenceLink[];
};
export type Dependency = {
  id: string;
  title: string;
  /** Only populate dependencies from explicitly identified dependency relationships. */
  relationshipBasis: string;
  readiness: ContextField<'ready' | 'not-ready'>;
  ownerIds: ContextField<string[]>;
  evidence: EvidenceLink[];
};
export type ContextRelationship = {
  id: string;
  sourceId: string;
  targetId: string;
  targetKey?: string;
  label: string;
  basis: 'jira-issue-link' | 'explicit-source-relationship';
  direction?: 'inward' | 'outward';
  sourceTypeId?: string;
  evidence: EvidenceLink[];
};

export type SourceResult<T> =
  | {
      state: 'available' | 'partial';
      data: T;
      collectedAt: string;
      coverage: { hasMore: boolean; scope: string };
    }
  | {
      state: 'unavailable';
      reason: 'not-connected' | 'not-configured' | 'access-not-approved' | 'not-requested';
    }
  | { state: 'denied' | 'error'; code: string; attemptedAt: string };

export type ConfluenceContext = {
  pages: ConfluencePage[];
  decisions: DecisionRecord[];
  requirements: RequirementPage[];
  pageStates?: AggregatedConfluencePageState[];
  fetchedCount?: number;
  cappedCount?: number;
  jiraHasMore?: boolean;
  jiraDescriptionsPartial?: boolean;
};
export type GraphContext = {
  people: Person[];
  teams: Team[];
  dependencies: Dependency[];
  relationships: ContextRelationship[];
  dependencyStates?: AggregatedDependencyState[];
  fetchedRequests?: number;
  cappedCount?: number;
  jiraHasMore?: boolean;
  sourceFailures?: SourceIssueFailure[];
  partialErrorCount?: number;
  uncheckedIssueCount?: number;
};
export type ContextSources = {
  jira: SourceResult<ReleaseIssuesPage>;
  confluence: SourceResult<ConfluenceContext>;
  bitbucket: SourceResult<PullRequest[]>;
  teamworkGraph: SourceResult<GraphContext>;
};

export type ReleaseContext = {
  releaseId: string;
  title: string;
  status: string;
  dueDate?: string;
  issues: JiraIssue[];
  pages: ConfluencePage[];
  decisions: DecisionRecord[];
  requirements: RequirementPage[];
  pullRequests: PullRequest[];
  dependencies: Dependency[];
  people: Person[];
  teams: Team[];
  relationships: ContextRelationship[];
  evidence: EvidenceLink[];
  sources: ContextSources;
  collectionWindow: { firstCollectedAt: string; lastCollectedAt: string };
  coverage: ReleaseIssuesPage['coverage'];
};
