import type { RiskDeduction, RiskFinding } from '../types/risk';

export const BASE_CONFIDENCE_SCORE = 100;

export type ConfidenceScoreBreakdown = {
  baseScore: number;
  totalDeductions: number;
  confidenceScore: number;
  clamped: boolean;
  deductions: RiskDeduction[];
};

/** Computes the clamped 0-100 confidence score and itemised deductions from risk findings. */
export function calculateConfidenceScore(
  findings: readonly RiskFinding[],
): ConfidenceScoreBreakdown {
  const deductions: RiskDeduction[] = [];
  for (const finding of findings) {
    const amount =
      Number.isFinite(finding.scoreImpact) && finding.scoreImpact > 0 ? finding.scoreImpact : 0;
    if (amount > 0) {
      deductions.push({
        findingId: finding.id,
        ruleId: finding.ruleId,
        title: finding.title,
        severity: finding.severity,
        amount,
      });
    }
  }
  const totalDeductions = deductions.reduce((sum, item) => sum + item.amount, 0);
  const rawScore = BASE_CONFIDENCE_SCORE - totalDeductions;
  const confidenceScore = Math.max(0, Math.min(BASE_CONFIDENCE_SCORE, rawScore));

  return {
    baseScore: BASE_CONFIDENCE_SCORE,
    totalDeductions,
    confidenceScore,
    clamped: rawScore !== confidenceScore,
    deductions,
  };
}
