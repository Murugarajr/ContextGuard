/**
 * Opt-in semantic claim extraction (Phase 4, Increment 1).
 *
 * Model-generated claim candidates are advisory only: they are never `RiskFinding`s, never enter
 * `evaluateReleaseRisk`, never change the confidence score, and are never persisted (no Forge KVS,
 * no snapshots). See docs/PHASE4_SEMANTIC_CLAIMS_PLAN.md.
 */

/**
 * Starting bounds approved as D6 (2026-12-12). Tune only after live runs, with approval.
 * Character counts apply to the sanitised text actually sent to the model.
 */
export const CLAIM_LIMITS = {
  /** Total characters of page and issue segment text sent in one request (one page). */
  inputCharacters: 20_000,
  /** Characters of page prose lines (the largest segment family) within the input budget. */
  proseCharacters: 12_000,
  /** Maximum prose lines sent per page. */
  proseLines: 200,
  /** Maximum Page Properties rows sent per page. */
  pageProperties: 30,
  /** Maximum status macros sent per page. */
  statusMacros: 10,
  /** Maximum labels sent per page. */
  labels: 20,
  /** Maximum headings sent per page. */
  headings: 40,
  /** Maximum referencing Jira issues sent alongside one page. */
  issuesPerPage: 5,
  /** Characters of one issue's acceptance criteria section. */
  acceptanceCriteriaCharacters: 2_000,
  /** Characters of one issue summary. */
  summaryCharacters: 255,
  /** Characters of the page title. */
  titleCharacters: 255,
  /** Characters of one label. */
  labelCharacters: 60,
  /** Characters of one structured segment (property, status, heading, prose line). */
  segmentCharacters: 240,
  /** Maximum claims accepted from one model response. */
  maxClaims: 12,
  /** Maximum issue relations accepted per claim. */
  maxRelationsPerClaim: 3,
  /** Maximum characters of one quoted evidence excerpt. */
  excerptCharacters: 300,
  /** Minimum characters of a quoted excerpt, unless it quotes its whole (shorter) segment. */
  minExcerptCharacters: 12,
  /**
   * Output token cap requested from the model (D10, 6.1.0). Was 1,500 in 6.0.0, which cut off 5 of
   * 9 live responses. Haiku 5.5 allows 64K output tokens; 4,000 keeps generation inside the 20 s
   * model timeout at the observed rate (about 250 tokens/s).
   */
  maxOutputTokens: 4_000,
  /** Internal model timeout; the Forge UI resolver runtime limit is 25 s. */
  modelTimeoutMs: 20_000,
  /** Raw model output larger than this is rejected without parsing. */
  rawOutputCharacters: 40_000,
} as const;

/**
 * What the prompt ASKS for (D10, 6.1.0), kept below the validator bounds in `CLAIM_LIMITS` so the
 * typical response fits well inside `maxOutputTokens`. Validation still enforces `CLAIM_LIMITS`.
 */
export const CLAIM_PROMPT_TARGETS = {
  claims: 8,
  relationsPerClaim: 2,
  subjectCharacters: 80,
  objectCharacters: 160,
  constraintCharacters: 160,
  excerptCharacters: 200,
  rationaleCharacters: 120,
} as const;

/** Model confidence at or above this may be `advisory`; below it is always `needs-review` (D6). */
export const CLAIM_REVIEW_THRESHOLD = 0.7;
/** Model confidence at or above this is labelled "high" (display only). */
export const CLAIM_HIGH_CONFIDENCE = 0.85;

export const CLAIM_SCHEMA_VERSION = 'claims.v1';

export type ClaimSegmentKind =
  | 'title'
  | 'property'
  | 'status'
  | 'label'
  | 'heading'
  | 'prose'
  | 'jira-summary'
  | 'jira-status'
  | 'jira-ac';

/** One sanitised, bounded passage sent to the model, addressable by a stable ID. */
export type ClaimInputSegment = {
  /** `page.title`, `prop:<n>`, `status:<n>`, `label:<n>`, `h:<n>`, `p:<n>`, `jira:<KEY>:<field>`. */
  id: string;
  kind: ClaimSegmentKind;
  /** Human-readable location shown with a candidate, e.g. "Page Properties row 2". */
  label: string;
  text: string;
  issueKey?: string;
};

export type ClaimRedactionKind = 'email' | 'account-id' | 'token' | 'url';

export type ClaimTruncationReason =
  | 'source-metadata-truncated'
  | 'prose-line-limit'
  | 'heading-limit'
  | 'property-limit'
  | 'segment-limit'
  | 'prose-budget'
  | 'issue-limit'
  | 'input-budget';

export type ClaimAcceptanceCriteriaState = 'sent' | 'unavailable' | 'not-found' | 'dropped';

/** What was (and was not) sent, for disclosure. Never contains page or issue text. */
export type ClaimInputDisclosure = {
  segmentCount: number;
  characters: number;
  truncated: boolean;
  truncationReasons: ClaimTruncationReason[];
  droppedSegments: number;
  redactions: Partial<Record<ClaimRedactionKind, number>>;
  issues: { issueKey: string; acceptanceCriteria: ClaimAcceptanceCriteriaState }[];
  /** Referencing issues beyond `CLAIM_LIMITS.issuesPerPage`, not sent. */
  omittedIssues: number;
  labels: 'sent' | 'unavailable';
  versionHistory: 'complete' | 'partial' | 'unavailable';
  jiraHasMore: boolean;
  jiraDescriptionsPartial: boolean;
};

export type ClaimExtractionInput = {
  pageId: string;
  pageVersion: number;
  pageTitle: string;
  pageUrl: string;
  modifiedAt?: string;
  segments: ClaimInputSegment[];
  disclosure: ClaimInputDisclosure;
};

export type ClaimKind = 'decision' | 'requirement' | 'constraint';
export type ClaimRelationType = 'consistent' | 'contradicts' | 'unclear';
export type ClaimReviewTier = 'needs-review' | 'advisory' | 'corroborated';
export type ClaimConfidenceLabel = 'low' | 'medium' | 'high';

export type ClaimTierReason =
  | 'low-confidence'
  | 'input-truncated'
  | 'prose-only'
  | 'possible-conflict'
  | 'structured-source'
  | 'corroborated-by-page-metadata'
  | 'corroborated-by-drift-rule';

export type SemanticClaimRelation = {
  issueKey: string;
  issueUrl: string;
  relation: ClaimRelationType;
  issueLocation: string;
  issueLocationLabel: string;
  issueExcerpt: string;
  rationale: string;
};

/** A validated, tiered claim candidate. Tier is assigned by ContextGuard code, never the model. */
export type SemanticClaim = {
  id: string;
  pageId: string;
  pageVersion: number;
  subject: string;
  predicate: string;
  object: string;
  constraint: string | null;
  kind: ClaimKind;
  sourceLocation: string;
  sourceLabel: string;
  evidenceExcerpt: string;
  confidence: number;
  confidenceLabel: ClaimConfidenceLabel;
  relations: SemanticClaimRelation[];
  tier: ClaimReviewTier;
  tierReasons: ClaimTierReason[];
  /** Always zero: candidates never affect release confidence. */
  scoreImpact: 0;
};

export type ClaimRejectionReason =
  | 'unknown-field'
  | 'invalid-field'
  | 'field-too-long'
  | 'unknown-source'
  | 'excerpt-not-verbatim'
  | 'invalid-confidence'
  | 'duplicate'
  | 'too-many-relations'
  | 'unknown-issue'
  | 'relation-excerpt-not-verbatim';

export type OutputRejectionReason =
  | 'empty-output'
  | 'output-too-large'
  | 'not-json'
  | 'not-object'
  | 'unknown-field'
  | 'schema-version-mismatch'
  | 'page-mismatch'
  | 'claims-not-array'
  | 'too-many-claims'
  | 'output-incomplete';

export type ClaimNotEvaluatedReason =
  | 'site-unavailable'
  | 'site-lookup-failed'
  | 'page-unavailable'
  | 'content-unavailable'
  | 'no-analyzable-content'
  | 'model-unavailable'
  | 'model-timeout'
  | 'model-rate-limited';

type PageRef = { pageId: string; pageVersion: number; pageTitle: string; pageUrl: string };

export type PageClaimResult =
  | (PageRef & {
      state: 'completed';
      analyzedAt: string;
      promptVersion: string;
      modelLabel: string;
      input: ClaimInputDisclosure;
      claims: SemanticClaim[];
      rejectedClaims: Partial<Record<ClaimRejectionReason, number>>;
    })
  | (PageRef & {
      state: 'rejected-output';
      analyzedAt: string;
      promptVersion: string;
      modelLabel: string;
      input: ClaimInputDisclosure;
      reason: OutputRejectionReason;
    })
  | {
      state: 'not-evaluated';
      pageId: string;
      reason: ClaimNotEvaluatedReason;
      /** Closed upstream reason code (e.g. a Confluence failure reason); never free text. */
      detail?: string;
    }
  | { state: 'stale-collection'; pageId: string; expectedVersion: number; currentVersion: number }
  | { state: 'not-configured' };

export type ClaimAnalysisStatus =
  | { state: 'configured'; modelLabel: string; promptVersion: string }
  | { state: 'not-configured'; promptVersion: string };
