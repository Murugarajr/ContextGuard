import type { ReleaseIssue } from './release';
import type { EvidenceLink } from './evidence';
import type { DriftEvaluation } from './drift';

/** General Phase 3 contract; defining it does not enable additional rules or scoring. */
export type RiskFinding = {
  id: string;
  ruleId: string;
  type:
    | 'blocker'
    | 'decision-drift'
    | 'missing-review'
    | 'dependency'
    | 'ownership'
    | 'test-gap'
    | 'stale-requirement'
    | 'acceptance-criteria'
    | 'incident-follow-up';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  explanation: string;
  evidence: EvidenceLink[];
  affectedObjects: string[];
  recommendedAction: string;
  scoreImpact: number;
  detectedAt: string;
};

export type BlockerFinding = {
  id: string;
  ruleId: 'unresolved-release-blocker';
  matchKind?: 'label' | 'linked-issue';
  issueId: string;
  issueKey: string;
  blockerIssueId?: string;
  blockerIssueKey?: string;
  severity: 'critical';
  title: string;
  explanation: string;
  recommendedAction: string;
  evidence: ReleaseIssue['evidence'];
  relatedEvidence?: ReleaseIssue['evidence'][];
  collectedAt: string;
};

export type BlockerEvaluation = {
  issueId: string;
  issueKey: string;
} & (
  | { outcome: 'match'; finding: BlockerFinding }
  | { outcome: 'no-match' }
  | { outcome: 'not-evaluated'; reason: string }
);

export type LinkedBlockerEvaluation = {
  issueId: string;
  issueKey: string;
  targetIssueId?: string;
  targetIssueKey?: string;
  linkId?: string;
} & (
  | { outcome: 'match'; finding: BlockerFinding }
  | { outcome: 'no-match' }
  | { outcome: 'not-evaluated'; reason: string }
);

/** One rule over retrieved visible issues; no release verdict or score. */
export type BlockerReport = {
  evaluations: BlockerEvaluation[];
  findings: BlockerFinding[];
  evaluatedCount: number;
  notEvaluatedCount: number;
};

export type DetailedBlockerReport = BlockerReport & {
  linkedEvaluations: LinkedBlockerEvaluation[];
  linkedFindings: BlockerFinding[];
  linkedEvaluatedCount: number;
  linkedNotEvaluatedCount: number;
};

export type AcceptanceCriteriaEvaluation = {
  issueId: string;
  issueKey: string;
} & (
  | { outcome: 'match'; finding: RiskFinding }
  | { outcome: 'no-match' }
  | { outcome: 'not-evaluated'; reason: string }
);

export type AcceptanceCriteriaReport = {
  evaluations: AcceptanceCriteriaEvaluation[];
  findings: RiskFinding[];
  evaluatedCount: number;
  notEvaluatedCount: number;
};

export type StaleRequirementEvaluation = {
  pageId: string;
  pageTitle?: string;
} & (
  | { outcome: 'match'; finding: RiskFinding }
  | { outcome: 'no-match' }
  | { outcome: 'not-evaluated'; reason: string }
);

export type StaleRequirementReport = {
  evaluations: StaleRequirementEvaluation[];
  findings: RiskFinding[];
  evaluatedCount: number;
  notEvaluatedCount: number;
};

export type DependencyReadinessEvaluation = {
  targetIssueId: string;
  targetKey?: string;
} & (
  | { outcome: 'match'; finding: RiskFinding }
  | { outcome: 'no-match' }
  | { outcome: 'not-evaluated'; reason: string }
);

export type DependencyReadinessReport = {
  evaluations: DependencyReadinessEvaluation[];
  findings: RiskFinding[];
  evaluatedCount: number;
  notEvaluatedCount: number;
};

export type RiskDeduction = {
  findingId: string;
  ruleId: string;
  title: string;
  severity: RiskFinding['severity'];
  amount: number;
};

export type NotEvaluatedItem = {
  ruleId: string;
  scope: string;
  reason: string;
  /** Present when the item is a decision-drift page whose version history was partial/unavailable. */
  basis?: 'version-history';
  /** Confluence page id for version-history items, used to group disclosures per page. */
  targetId?: string;
};

export type RuleEvaluationSummary = {
  ruleId: string;
  label: string;
  evaluatedCount: number;
  notEvaluatedCount: number;
  findingCount: number;
};

export type UnavailableSourceNote = {
  source: 'jira' | 'confluence' | 'bitbucket' | 'teamworkGraph' | 'release';
  label: string;
  state: 'partial' | 'unavailable' | 'denied' | 'error' | 'empty';
  message: string;
};

export type ReleaseRiskReport = {
  baseScore: number;
  confidenceScore: number;
  totalDeductions: number;
  clamped: boolean;
  deductions: RiskDeduction[];
  findings: RiskFinding[];
  ruleSummaries: RuleEvaluationSummary[];
  notEvaluatedItems: NotEvaluatedItem[];
  unavailableSources: UnavailableSourceNote[];
  isPartialAssessment: boolean;
  assessedAt: string;
  driftEvaluations?: DriftEvaluation[];
};
