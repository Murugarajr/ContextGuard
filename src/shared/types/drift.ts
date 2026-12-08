import type { SnapshotCompareResult } from './snapshot';
import type { RiskFinding } from './risk';

export type DecisionCueKind =
  'title-cue' | 'label-cue' | 'heading-cue' | 'page-property' | 'status-macro' | 'status-marker';

export type DecisionCueSourceField =
  'title' | 'labels' | 'headings' | 'page-properties' | 'status-macro' | 'content';

export type DecisionCueProvenance = {
  kind: DecisionCueKind;
  matchedText: string;
  sourceField: DecisionCueSourceField;
  role?: 'classification' | 'lifecycle-status';
  location?: string;
  pageVersion?: number;
  structured?: boolean;
};

export type PageClassificationBasis = 'decision' | 'requirement' | 'unclassified';

export type PageCueExtraction = {
  isDecisionOrSpec: boolean;
  classificationBasis: PageClassificationBasis;
  supersededStatus?: 'superseded' | 'deprecated' | 'rejected';
  cues: DecisionCueProvenance[];
  contentScanned: boolean;
  contentTruncated: boolean;
};

export type DriftRuleId =
  'decision-superseded' | 'decision-changed-after-work' | 'done-work-unready-dependency';

/**
 * Page versions created after one affected In Progress issue was last updated.
 * `coverage` is `complete` only when every collected version entry carried a valid timestamp and
 * the version listing was not bounded; otherwise the list may be incomplete (`partial`) or could
 * not be derived at all (`unavailable`).
 */
export type PostWorkIssueVersions = {
  issueKey: string;
  issueUpdatedAt: string;
  versions: number[];
  coverage: 'complete' | 'partial' | 'unavailable';
};

export type PageVersionHistorySummary = {
  availability: 'available' | 'partial' | 'unavailable' | 'not-requested';
  currentVersion?: number;
  inspectedVersions: number[];
  firstSupersededVersion?: number;
  firstSupersededAt?: string;
  /** Union of post-work versions across all affected issues (versions after the earliest update). */
  postWorkVersions?: number[];
  /** Per-issue post-work versions; each issue is compared against its own last-updated time. */
  postWorkByIssue?: PostWorkIssueVersions[];
  /**
   * Page-level version-history limitation (partial, unavailable, not collected, or untimed entries).
   * Disclosed once per page in the UI instead of being repeated inside each finding explanation.
   */
  limitationNote?: string;
  statusTransitionNote?: string;
};

export type DriftEvaluation = {
  ruleId: DriftRuleId | 'decision-drift';
  targetId: string;
  targetLabel?: string;
  pageVersion?: number;
  pageClassification?: PageClassificationBasis;
  cues?: DecisionCueProvenance[];
  versionHistory?: PageVersionHistorySummary;
} & (
  | { outcome: 'match'; finding: RiskFinding }
  | { outcome: 'no-match' }
  | {
      outcome: 'not-evaluated';
      reason: string;
      /** `version-history` marks the page-level fail-closed note for partial/unavailable history. */
      basis?: 'version-history';
    }
);

export type DriftReport = {
  evaluations: DriftEvaluation[];
  findings: RiskFinding[];
  suppressedStalePageIds: string[];
  evaluatedCount: number;
  notEvaluatedCount: number;
};

export type SnapshotDriftKind = 'done-regression' | 'summary-changed' | 'blocker-introduced';

export type SnapshotCommitmentDriftItem = {
  id: string;
  kind: SnapshotDriftKind;
  severity: 'high' | 'medium';
  issueKey: string;
  title: string;
  explanation: string;
  before: string;
  after: string;
};

export type SnapshotDriftSummary = {
  evaluatedCount: number;
  notEvaluatedItems: string[];
  unavailableEvidence: string[];
  items: SnapshotCommitmentDriftItem[];
  scoreImpact: 0;
};

export type SnapshotComparisonWithDrift = {
  comparison: Extract<SnapshotCompareResult, { state: 'available' }>['comparison'];
  drift: SnapshotDriftSummary;
};
