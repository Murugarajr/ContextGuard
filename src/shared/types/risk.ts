import type { ReleaseIssue } from './release';
import type { EvidenceLink } from './evidence';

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
  issueId: string;
  issueKey: string;
  severity: 'critical';
  title: string;
  explanation: string;
  recommendedAction: string;
  evidence: ReleaseIssue['evidence'];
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

/** One rule over retrieved visible issues; no release verdict or score. */
export type BlockerReport = {
  evaluations: BlockerEvaluation[];
  findings: BlockerFinding[];
  evaluatedCount: number;
  notEvaluatedCount: number;
};
