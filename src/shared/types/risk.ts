import type { ReleaseIssue } from './release';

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
