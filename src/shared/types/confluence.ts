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
export type ConfluencePageData = {
  title: ContextField<string>;
  version: ContextField<number>;
  ownerId: ContextField<string | null>;
  modifiedAt: ContextField<string>;
  content: DescriptionText | { state: 'unavailable'; reason: 'limit' };
  classification: 'unverified';
};
export type ConfluenceVersion = {
  number: number;
  createdAt: ContextField<string>;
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

export const CONFLUENCE_LIMITS = {
  metadataPages: 2,
  labelsPerPage: 50,
  versionsPerPage: 20,
  adfJsonCharacters: 200000,
} as const;
