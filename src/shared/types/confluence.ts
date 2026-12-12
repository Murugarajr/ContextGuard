import type { DescriptionReference } from './description';
import type { ContextField } from './release';
import type { DescriptionText } from './jiraContext';

export type ConfluenceFailure = {
  state: 'unavailable' | 'denied' | 'failed';
  reason:
    | 'not-connected'
    | 'site-unavailable'
    | 'site-lookup-failed'
    | 'authentication-required'
    | 'request-not-allowed'
    | 'not-found-or-inaccessible'
    | 'not-current'
    | 'access-denied'
    | 'rate-limited'
    | 'upstream-error'
    | 'response-limit'
    | 'missing'
    | 'malformed';
  attemptedAt: string;
};
export type PageProvenance = {
  source: 'confluence';
  pageId: string;
  url: string;
  endpoint: 'page' | 'labels' | 'versions';
  collectedAt: string;
};
export type ConfluencePageProperty = {
  key: string;
  value: string;
  source: 'page-properties-macro' | 'table';
  statusMacros: string[];
};

export type ConfluenceHeading = {
  level: number;
  text: string;
};

export type ConfluenceStatusMacro = {
  text: string;
  color?: string;
  location: 'body' | 'heading' | 'table';
};

export type ConfluenceStructuredMetadata = {
  headings: ConfluenceHeading[];
  pageProperties: ConfluencePageProperty[];
  statusMacros: ConfluenceStatusMacro[];
  proseLines: string[];
  /**
   * Zero-based indexes into `proseLines` of lines clipped to 240 characters at collection.
   * Absent when no line was clipped. Does not set `truncated` (drift rules read that flag).
   */
  clippedProseLines?: number[];
  /**
   * Zero-based indexes into `headings` of headings clipped to 160 characters at collection.
   * Absent when none was clipped. Does not set `truncated`.
   */
  clippedHeadings?: number[];
  /**
   * Zero-based indexes into `pageProperties` of rows whose value was clipped to 160 characters or
   * whose key was clipped to 60 at collection. Absent when none was clipped. Does not set `truncated`.
   */
  clippedPageProperties?: number[];
  truncated: boolean;
};

export type ConfluencePageData = {
  title: ContextField<string>;
  version: ContextField<number>;
  ownerId: ContextField<string | null>;
  modifiedAt: ContextField<string>;
  content: DescriptionText | { state: 'unavailable'; reason: 'limit' };
  classification: 'unverified';
  structuredMetadata?: ConfluenceStructuredMetadata;
};
export type ConfluenceVersion = {
  number: number;
  createdAt: ContextField<string>;
  statusCue?: 'superseded' | 'deprecated' | 'rejected';
  statusCueText?: string;
};
export type ConfluenceList<T> =
  | { state: 'not-requested' }
  | ConfluenceFailure
  | {
      state: 'available' | 'partial';
      items: T[];
      evidence: PageProvenance[];
      coverage: {
        pagesRetrieved: number;
        hasMore: boolean | null;
        scope: 'visible-page-labels' | 'visible-page-versions';
      };
      reasons: string[];
      continuationFailure?: ConfluenceFailure;
    };
export type ConfluenceCollection = {
  pageId: string;
  url: string;
  reference: DescriptionReference | null;
  attemptedAt: string;
  page:
    ConfluenceFailure | { state: 'available'; data: ConfluencePageData; evidence: PageProvenance };
  labels: ConfluenceList<string>;
  versions: ConfluenceList<ConfluenceVersion>;
};

export type ConfluenceReferenceIssueRef = {
  issueId: string;
  issueKey: string;
  issueUrl: string;
  collectedAt: string;
};

export type ConfluenceReferenceCandidate = {
  pageId: string;
  url: string;
  reference: DescriptionReference;
  referencedBy: ConfluenceReferenceIssueRef[];
};

export type AggregatedConfluencePageState =
  | {
      state: 'collected';
      pageId: string;
      url: string;
      referencedBy: ConfluenceReferenceIssueRef[];
      collectedAt: string;
      data: ConfluencePageData;
      labels: ConfluenceList<string>;
      versions: ConfluenceList<ConfluenceVersion>;
    }
  | {
      state: 'not-collected';
      pageId: string;
      url: string;
      referencedBy: ConfluenceReferenceIssueRef[];
      reason:
        | 'limit-reached'
        | 'not-connected'
        | 'authentication-required'
        | 'rate-limited'
        | 'site-unavailable'
        | 'site-lookup-failed';
    }
  | {
      state: 'unavailable' | 'denied' | 'failed';
      pageId: string;
      url: string;
      referencedBy: ConfluenceReferenceIssueRef[];
      reason: ConfluenceFailure['reason'];
      attemptedAt: string;
    };

export type ReleaseConfluenceResult =
  | {
      state: 'site-unavailable' | 'site-lookup-failed';
      attemptedAt: string;
    }
  | {
      state: 'not-connected';
      attemptedAt: string;
      totalReferences: number;
      cappedCount: number;
      pageStates: AggregatedConfluencePageState[];
      jiraHasMore: boolean;
      jiraDescriptionsPartial: boolean;
    }
  | {
      state: 'completed';
      collectedAt: string;
      totalReferences: number;
      fetchedCount: number;
      cappedCount: number;
      pageStates: AggregatedConfluencePageState[];
      jiraHasMore: boolean;
      jiraDescriptionsPartial: boolean;
    };

export const CONFLUENCE_LIMITS = {
  metadataPages: 2,
  labelsPerPage: 50,
  versionsPerPage: 20,
  adfJsonCharacters: 200000,
} as const;

export const RELEASE_CONFLUENCE_PAGE_CAP = 5;
export const MAX_JIRA_PAGES_FOR_CONFLUENCE = 2;
