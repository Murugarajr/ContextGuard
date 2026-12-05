// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfidenceHeader } from '../../src/frontend/components/ConfidenceHeader';
import type { ReleaseRiskReport } from '../../src/shared/types/risk';

afterEach(cleanup);

const sampleReport: ReleaseRiskReport = {
  baseScore: 100,
  confidenceScore: 0,
  totalDeductions: 105,
  clamped: true,
  deductions: [
    {
      findingId: 'unresolved-release-blocker:101',
      ruleId: 'unresolved-release-blocker',
      title: 'Unresolved release blocker: PAY-1',
      severity: 'critical',
      amount: 25,
    },
    {
      findingId: 'missing-acceptance-criteria:101',
      ruleId: 'missing-acceptance-criteria',
      title: 'Missing acceptance criteria: PAY-1',
      severity: 'medium',
      amount: 5,
    },
  ],
  findings: [],
  ruleSummaries: [],
  notEvaluatedItems: [
    {
      ruleId: 'unresolved-linked-blocker',
      scope: 'PAY-1 -> EXT-9',
      reason: 'Linked blocker EXT-9 is outside the collected release context.',
    },
  ],
  unavailableSources: [
    {
      source: 'bitbucket',
      label: 'Bitbucket',
      state: 'unavailable',
      message: 'Bitbucket pull requests are not connected.',
    },
  ],
  isPartialAssessment: true,
  assessedAt: '2026-11-04T12:00:00.000Z',
};

describe('ConfidenceHeader', () => {
  it('displays overall confidence, clamped deductions, unavailable evidence, and not-evaluated items separately', async () => {
    render(<ConfidenceHeader report={sampleReport} />);

    expect(screen.getByRole('heading', { name: 'Release confidence: 0 / 100' })).toBeTruthy();
    expect(
      screen.getByText(/Base 100 − 105 total deductions = 0 \(clamped to 0–100\)/),
    ).toBeTruthy();
    expect(screen.getByText(/Partial assessment:/)).toBeTruthy();

    const deductions = screen.getByLabelText('Itemised deductions');
    expect(
      within(deductions).getByText(/Unresolved release blocker: PAY-1 \(critical\)/),
    ).toBeTruthy();
    expect(within(deductions).getByText('−25')).toBeTruthy();
    expect(
      within(deductions).getByText(/Missing acceptance criteria: PAY-1 \(medium\)/),
    ).toBeTruthy();
    expect(within(deductions).getByText('−5')).toBeTruthy();

    const unavailable = screen.getByLabelText('Unavailable evidence');
    expect(within(unavailable).getByText(/Bitbucket pull requests are not connected/)).toBeTruthy();

    const notEvaluated = screen.getByLabelText('Not-evaluated items');
    await userEvent.click(within(notEvaluated).getByText(/1 item could not be evaluated/));
    expect(
      within(notEvaluated).getByText(
        /Linked blocker EXT-9 is outside the collected release context/,
      ),
    ).toBeTruthy();
  });

  it('shows empty states cleanly when no deductions or unevaluated items exist', () => {
    render(
      <ConfidenceHeader
        report={{
          ...sampleReport,
          confidenceScore: 100,
          totalDeductions: 0,
          clamped: false,
          deductions: [],
          notEvaluatedItems: [],
          unavailableSources: [],
          isPartialAssessment: false,
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Release confidence: 100 / 100' })).toBeTruthy();
    expect(screen.getByText('No deductions from evaluated Jira rules.')).toBeTruthy();
    expect(screen.getByText('All configured context sources were available.')).toBeTruthy();
    expect(
      screen.getByText('All active Jira rules had complete evidence for retrieved issues.'),
    ).toBeTruthy();
  });
});
