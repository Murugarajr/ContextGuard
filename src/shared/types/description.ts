export type DescriptionSource = {
  type: 'jira-description';
  issueId: string;
  issueKey: string;
  issueUrl: string;
  collectedAt: string;
};

export type DescriptionReference = {
  pageId: string;
  /** A canonical Confluence page URL; absolute origins are checked against the UI site context. */
  url: string;
  origin?: string;
  relationship: 'references';
  basis: 'hyperlink-in-collected-description';
  source: DescriptionSource;
  occurrences: { path: string; href: string; text?: string }[];
};

export type ExtractionLimit =
  'node-limit' | 'depth-limit' | 'link-limit' | 'malformed-fragment' | 'unsupported-node';
export type UnsupportedLink =
  'unsafe-or-invalid-url' | 'unsupported-target' | 'inline-card-data' | 'cross-site';

export type CollectedDescriptionReferences = {
  state: 'available';
  references: DescriptionReference[];
  source: DescriptionSource;
  extraction: 'complete' | 'partial';
  limits: ExtractionLimit[];
  inspectedElements: number;
  unsupportedLinks: number;
  unsupportedReasons: UnsupportedLink[];
};

export type DescriptionReferences =
  { state: 'unavailable'; reason: 'missing' | 'malformed' } | CollectedDescriptionReferences;

export type ScopedDescriptionReferences =
  | DescriptionReferences
  | {
      state: 'site-unavailable';
      collection: CollectedDescriptionReferences;
    };
