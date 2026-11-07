import type { DescriptionReferences } from './description';
import type { JiraIssueContext } from './jiraContext';

/** Jira-only context types. Target content and a release verdict are not represented. */
export type ReleaseKind = 'version' | 'epic';

export type ReleaseSelection = { kind: ReleaseKind; id: string };

export type ReleaseOption = ReleaseSelection & {
  title: string;
  status: string;
  dueDate?: string;
};

export type ReleaseIssue = {
  id: string;
  key: string;
  summary: string;
  status: string;
  statusCategory?: string;
  type: string;
  /** Null is explicitly unassigned; absent means unavailable. */
  assignee?: string | null;
  updatedAt?: string;
  url: string;
  labels: ContextField<string[]>;
  resolution: ContextField<JiraResolution | null>;
  descriptionReferences: DescriptionReferences;
  /** Older fixture/snapshot values may omit this; omission means unavailable, never empty. */
  jiraContext?: JiraIssueContext;
  evidence: { source: 'jira'; type: 'jira-issue'; objectKey: string; url: string };
  collectedAt: string;
};

export type ContextField<T> =
  { state: 'available'; value: T } | { state: 'unavailable'; reason: 'missing' | 'malformed' };

export type JiraResolution = { id: string; name: string };

export type IssueCoverage = {
  scope: 'visible-issues-in-selected-release';
  startedFromFirstPage: boolean;
  pagesRetrieved: number;
  uniqueIssuesLoaded: number;
  hasMore: boolean;
  firstCollectedAt: string;
  lastCollectedAt: string;
};

export type ReleaseOptionsPage = {
  releases: ReleaseOption[];
  versionStartAt?: number;
  epicNextPageToken?: string;
};

export type ReleaseIssuesPage = {
  release: ReleaseOption;
  issues: ReleaseIssue[];
  nextPageToken?: string;
  collectedAt: string;
  coverage: IssueCoverage;
};
