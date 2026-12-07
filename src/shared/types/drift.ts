import type { SnapshotCompareResult } from './snapshot';
import type { RiskFinding } from './risk';

export type DecisionCueKind = 'title-cue' | 'label-cue' | 'heading-cue' | 'status-marker';

export type DecisionCueProvenance = {
  kind: DecisionCueKind;
  matchedText: string;
  sourceField: 'title' | 'content' | 'labels';
};

export type PageCueExtraction = {
  isDecisionOrSpec: boolean;
  supersededStatus?: 'superseded' | 'deprecated' | 'rejected';
  cues: DecisionCueProvenance[];
  contentScanned: boolean;
  contentTruncated: boolean;
};

export type DriftRuleId =
  'decision-superseded' | 'decision-changed-after-work' | 'done-work-unready-dependency';

export type DriftEvaluation = {
  ruleId: DriftRuleId | 'decision-drift';
  targetId: string;
  targetLabel?: string;
  cues?: DecisionCueProvenance[];
} & (
  | { outcome: 'match'; finding: RiskFinding }
  | { outcome: 'no-match' }
  | { outcome: 'not-evaluated'; reason: string }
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
