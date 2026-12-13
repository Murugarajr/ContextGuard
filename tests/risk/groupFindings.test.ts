import { describe, expect, it } from 'vitest';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import { assembleReleaseContext } from '../../src/shared/context/releaseContext';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import { groupImpact, groupRepeated } from '../../src/shared/risk/groupFindings';
import { adf, criteria } from '../fixtures/criteria';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

const issue = (number: number, description: unknown, labels: string[] = []) => ({
  ...blockerIssue,
  id: String(100 + number),
  key: `PAY-${number}`,
  url: `/browse/PAY-${number}`,
  labels: { state: 'available' as const, value: labels },
  evidence: {
    ...blockerIssue.evidence,
    objectKey: `PAY-${number}`,
    url: `/browse/PAY-${number}`,
  },
  jiraContext: normalizeJiraContext(
    { description, issuelinks: [] },
    `PAY-${number}`,
    blockerIssue.collectedAt,
  ),
});
const reportFor = (issues: ReturnType<typeof issue>[]) =>
  evaluateReleaseRisk(assembleReleaseContext({ ...blockerContext, issues }));

describe('groupRepeated', () => {
  it('combines missing and insufficient criteria separately, and leaves other rules alone', () => {
    const report = reportFor([
      issue(1, adf('Nothing here.')),
      issue(2, criteria('TBD')),
      issue(3, adf('Nothing here.'), ['release-blocker']),
      issue(4, criteria('Soon')),
      issue(5, adf('Nothing here.'), ['release-blocker']),
    ]);
    const groups = groupRepeated(report.findings);

    expect(groups.map((group) => [group.title, groupImpact(group)])).toEqual([
      ['Unresolved release blocker: PAY-3', 25],
      ['Unresolved release blocker: PAY-5', 25],
      ['3 issues have no acceptance criteria in their descriptions', 15],
      ['2 issues have empty or very short acceptance criteria', 10],
    ]);
    // Nothing is lost, and the points still add up to the engine's own total.
    expect(groups.flatMap((group) => group.items)).toHaveLength(report.findings.length);
    expect(groups.reduce((sum, group) => sum + groupImpact(group), 0)).toBe(report.totalDeductions);
    expect(report.confidenceScore).toBe(25);
  });

  it('keeps the original title and next step when only one issue is affected', () => {
    const report = reportFor([issue(1, adf('Nothing here.'))]);
    expect(groupRepeated(report.findings)).toEqual([
      { title: 'Missing acceptance criteria: PAY-1', items: report.findings },
    ]);
  });

  it('does not group another rule that happens to use the same wording', () => {
    const items = [1, 2].map((id) => ({
      ruleId: 'other-rule',
      title: `Missing acceptance criteria: PAY-${id}`,
    }));
    expect(groupRepeated(items)).toHaveLength(2);
  });
});
