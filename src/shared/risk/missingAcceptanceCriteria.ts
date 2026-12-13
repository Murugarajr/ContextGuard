import type { EvidenceLink } from '../types/evidence';
import type { ReleaseIssue } from '../types/release';
import type {
  AcceptanceCriteriaEvaluation,
  AcceptanceCriteriaReport,
  RiskFinding,
} from '../types/risk';
import { hasValidIssueEvidence, validCollectionTime } from './openBlockers';

export const MISSING_AC_RULE_ID = 'missing-acceptance-criteria';
/** Title prefixes; `groupFindings.ts` uses them to combine findings that say the same thing. */
export const MISSING_AC_TITLE = 'Missing acceptance criteria';
export const INSUFFICIENT_AC_TITLE = 'Insufficient acceptance criteria';
export const MIN_ACCEPTANCE_CRITERIA_LENGTH = 20;
export const MISSING_AC_DEDUCTION = 5;

const PLACEHOLDER_CRITERIA = /^(?:tbd|todo|to\s+be\s+determined|n\/a|na|none|pending|\?+|-+)$/i;

const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

function issueEvidenceLink(issue: ReleaseIssue): EvidenceLink {
  return {
    id: `jira:${issue.id}`,
    source: 'jira',
    type: 'jira-issue',
    label: issue.key,
    objectKey: issue.key,
    url: issue.evidence.url,
    collectedAt: issue.collectedAt,
  };
}

function unavailableReason(
  reason: 'missing-description' | 'malformed-description' | 'partial-description',
): string {
  switch (reason) {
    case 'missing-description':
      return 'Jira description was not available in the collected fields.';
    case 'malformed-description':
      return 'Jira description could not be parsed.';
    case 'partial-description':
      return 'Jira description was only partially inspected; acceptance criteria completeness is unconfirmed.';
  }
}

export function evaluateMissingAcceptanceCriteria(
  issues: readonly ReleaseIssue[],
): AcceptanceCriteriaReport {
  const unique = new Map(issues.map((issue) => [issue.id, issue]));
  const evaluations: AcceptanceCriteriaEvaluation[] = [];

  for (const issue of unique.values()) {
    const identity = { issueId: issue.id, issueKey: issue.key };
    if (!text(issue.id) || !text(issue.key)) {
      evaluations.push({
        ...identity,
        outcome: 'not-evaluated',
        reason: 'Issue identity unavailable or invalid.',
      });
      continue;
    }
    if (!validCollectionTime(issue.collectedAt)) {
      evaluations.push({
        ...identity,
        outcome: 'not-evaluated',
        reason: 'Collection time unavailable or invalid.',
      });
      continue;
    }
    if (!hasValidIssueEvidence(issue)) {
      evaluations.push({
        ...identity,
        outcome: 'not-evaluated',
        reason: 'Issue evidence link unavailable or invalid.',
      });
      continue;
    }

    const criteria = issue.jiraContext?.acceptanceCriteria;
    if (!criteria) {
      evaluations.push({
        ...identity,
        outcome: 'not-evaluated',
        reason: 'Acceptance criteria evidence unavailable (Jira context not collected).',
      });
      continue;
    }
    if (criteria.state === 'unavailable') {
      evaluations.push({
        ...identity,
        outcome: 'not-evaluated',
        reason: unavailableReason(criteria.reason),
      });
      continue;
    }

    const findingBase = {
      id: `${MISSING_AC_RULE_ID}:${issue.id}`,
      ruleId: MISSING_AC_RULE_ID,
      type: 'acceptance-criteria' as const,
      severity: 'medium' as const,
      evidence: [issueEvidenceLink(issue)],
      affectedObjects: [issue.key],
      scoreImpact: MISSING_AC_DEDUCTION,
      detectedAt: issue.collectedAt,
    };

    if (criteria.state === 'not-found-in-description') {
      const finding: RiskFinding = {
        ...findingBase,
        title: `${MISSING_AC_TITLE}: ${issue.key}`,
        explanation: `No explicit "Acceptance criteria" heading was found in ${issue.key}'s collected Jira description (custom fields are not inspected).`,
        recommendedAction: `Ask the owner of ${issue.key} to add testable acceptance criteria under an "Acceptance criteria" heading in the Jira description.`,
      };
      evaluations.push({ ...identity, outcome: 'match', finding });
      continue;
    }

    const normalized = criteria.text.trim().replace(/\s+/g, ' ');
    if (
      normalized.length === 0 ||
      PLACEHOLDER_CRITERIA.test(normalized) ||
      normalized.length < MIN_ACCEPTANCE_CRITERIA_LENGTH
    ) {
      const detail =
        normalized.length === 0
          ? `The "Acceptance criteria" section in ${issue.key} is empty.`
          : PLACEHOLDER_CRITERIA.test(normalized)
            ? `The "Acceptance criteria" section in ${issue.key} contains only placeholder text ("${normalized}").`
            : `The "Acceptance criteria" section in ${issue.key} is too short (${normalized.length} characters; minimum ${MIN_ACCEPTANCE_CRITERIA_LENGTH}) to verify testable conditions.`;
      const finding: RiskFinding = {
        ...findingBase,
        title: `${INSUFFICIENT_AC_TITLE}: ${issue.key}`,
        explanation: `${detail} (Custom fields are not inspected.)`,
        recommendedAction: `Ask the owner of ${issue.key} to expand the acceptance criteria with clear, testable completion conditions.`,
      };
      evaluations.push({ ...identity, outcome: 'match', finding });
      continue;
    }

    evaluations.push({ ...identity, outcome: 'no-match' });
  }

  const findings = evaluations.flatMap((result) =>
    result.outcome === 'match' ? [result.finding] : [],
  );
  const notEvaluatedCount = evaluations.filter(
    (result) => result.outcome === 'not-evaluated',
  ).length;

  return {
    evaluations,
    findings,
    evaluatedCount: evaluations.length - notEvaluatedCount,
    notEvaluatedCount,
  };
}
