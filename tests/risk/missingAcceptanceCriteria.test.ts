import { describe, expect, it } from 'vitest';
import {
  evaluateMissingAcceptanceCriteria,
  MIN_ACCEPTANCE_CRITERIA_LENGTH,
  MISSING_AC_DEDUCTION,
  MISSING_AC_RULE_ID,
} from '../../src/shared/risk/missingAcceptanceCriteria';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { AcceptanceCriteria } from '../../src/shared/types/jiraContext';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerIssue } from '../fixtures/releaseContext';

function issueWithCriteria(
  acceptanceCriteria: AcceptanceCriteria,
  overrides: Partial<ReleaseIssue> = {},
): ReleaseIssue {
  const baseContext = normalizeJiraContext(
    {},
    overrides.key ?? blockerIssue.key,
    blockerIssue.collectedAt,
  );
  return {
    ...blockerIssue,
    ...overrides,
    jiraContext: {
      ...baseContext,
      acceptanceCriteria,
    },
  };
}

describe('missing acceptance criteria rule', () => {
  it('passes when explicit acceptance criteria text meets the minimum actionable length', () => {
    const issue = issueWithCriteria({
      state: 'available',
      text: 'Returns HTTP 200 with a persisted refund ID and records an audit entry.',
      basis: 'explicit-description-heading',
    });
    const report = evaluateMissingAcceptanceCriteria([issue]);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.evaluations[0]).toMatchObject({ issueId: '101', outcome: 'no-match' });
  });

  it('detects missing acceptance criteria when heading is absent from collected description', () => {
    const issue = issueWithCriteria({
      state: 'not-found-in-description',
      basis: 'explicit-description-heading',
    });
    const report = evaluateMissingAcceptanceCriteria([issue]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.findings).toEqual([
      expect.objectContaining({
        id: `${MISSING_AC_RULE_ID}:101`,
        ruleId: MISSING_AC_RULE_ID,
        type: 'acceptance-criteria',
        severity: 'medium',
        title: 'Missing acceptance criteria: PAY-1',
        scoreImpact: MISSING_AC_DEDUCTION,
        affectedObjects: ['PAY-1'],
        detectedAt: blockerIssue.collectedAt,
      }),
    ]);
  });

  it.each([
    ['empty text', '', 'is empty'],
    ['whitespace only', '   \n\t  ', 'is empty'],
    ['TBD placeholder', 'TBD', 'placeholder text'],
    ['N/A placeholder', 'n/a', 'placeholder text'],
    [
      'too short',
      'Must work ok',
      `${'Must work ok'.length} characters; minimum ${MIN_ACCEPTANCE_CRITERIA_LENGTH}`,
    ],
  ])('detects insufficient acceptance criteria (%s)', (_label, text, expectedExplanation) => {
    const issue = issueWithCriteria({
      state: 'available',
      text,
      basis: 'explicit-description-heading',
    });
    const report = evaluateMissingAcceptanceCriteria([issue]);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      ruleId: MISSING_AC_RULE_ID,
      severity: 'medium',
      title: 'Insufficient acceptance criteria: PAY-1',
      scoreImpact: MISSING_AC_DEDUCTION,
      explanation: expect.stringContaining(expectedExplanation),
    });
  });

  it.each([
    ['missing-description', 'not available'],
    ['malformed-description', 'could not be parsed'],
    ['partial-description', 'partially inspected'],
  ] as const)(
    'marks %s as not-evaluated instead of inventing a finding',
    (reason, expectedText) => {
      const issue = issueWithCriteria({ state: 'unavailable', reason });
      const report = evaluateMissingAcceptanceCriteria([issue]);
      expect(report.findings).toEqual([]);
      expect(report.evaluatedCount).toBe(0);
      expect(report.notEvaluatedCount).toBe(1);
      expect(report.evaluations[0]).toMatchObject({
        outcome: 'not-evaluated',
        reason: expect.stringContaining(expectedText),
      });
    },
  );

  it('marks omitted jiraContext or invalid issue metadata as not-evaluated', () => {
    const noContext: ReleaseIssue = { ...blockerIssue, jiraContext: undefined };
    const badEvidence: ReleaseIssue = issueWithCriteria(
      { state: 'not-found-in-description', basis: 'explicit-description-heading' },
      { evidence: { ...blockerIssue.evidence, objectKey: 'OTHER-1' } },
    );
    const report = evaluateMissingAcceptanceCriteria([
      noContext,
      { ...badEvidence, id: '102', key: 'PAY-2' },
    ]);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(0);
    expect(report.notEvaluatedCount).toBe(2);
  });

  it('deduplicates by issue ID using latest observation without mutating input', () => {
    const missing = issueWithCriteria({
      state: 'not-found-in-description',
      basis: 'explicit-description-heading',
    });
    const valid = issueWithCriteria({
      state: 'available',
      text: 'All refund edge cases return deterministic error payloads and audit events.',
      basis: 'explicit-description-heading',
    });
    const input = [missing, valid];
    const snapshot = structuredClone(input);
    const report = evaluateMissingAcceptanceCriteria(input);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(1);
    expect(input).toEqual(snapshot);
  });
});
