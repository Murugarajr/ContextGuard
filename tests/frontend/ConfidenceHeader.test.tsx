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
    expect(
      screen.getByText(
        'Partial assessment: derived only from the collected context. Some sources remain unavailable and some items could not be evaluated.',
      ),
    ).toBeTruthy();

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

  it('shows empty states cleanly when no deductions, unavailable sources, or unevaluated items exist', () => {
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
    expect(screen.queryByText(/Partial assessment:/)).toBeNull();
    expect(screen.getByText('No deductions from evaluated risk rules.')).toBeTruthy();
    expect(screen.getByText('All configured context sources were available.')).toBeTruthy();
    expect(
      screen.getByText('All active risk rules had complete evidence for the collected context.'),
    ).toBeTruthy();
  });

  it('keeps the not-evaluated empty state accurate for Jira-only context with unavailable sources', () => {
    render(
      <ConfidenceHeader
        report={{
          ...sampleReport,
          confidenceScore: 70,
          totalDeductions: 30,
          clamped: false,
          ruleSummaries: [
            {
              ruleId: 'unresolved-release-blocker',
              label: 'Open release blockers (label)',
              evaluatedCount: 2,
              notEvaluatedCount: 0,
              findingCount: 1,
            },
            {
              ruleId: 'stale-requirement',
              label: 'Stale requirement pages',
              evaluatedCount: 0,
              notEvaluatedCount: 0,
              findingCount: 0,
            },
          ],
          notEvaluatedItems: [],
          unavailableSources: [
            {
              source: 'confluence',
              label: 'Confluence',
              state: 'unavailable',
              message:
                'Confluence pages and requirement/decision history are not collected in the release-wide risk check.',
            },
            {
              source: 'bitbucket',
              label: 'Bitbucket',
              state: 'unavailable',
              message: 'Bitbucket pull requests are not connected.',
            },
            {
              source: 'teamworkGraph',
              label: 'Teamwork Graph',
              state: 'unavailable',
              message: 'Teamwork Graph is not approved.',
            },
          ],
          isPartialAssessment: true,
        }}
      />,
    );

    expect(
      screen.getByText(
        'Partial assessment: derived only from the collected context. Some sources remain unavailable.',
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/derived only from retrieved visible Jira issues/)).toBeNull();
    const unavailable = screen.getByLabelText('Unavailable evidence');
    expect(within(unavailable).getByText('Confluence')).toBeTruthy();
    expect(within(unavailable).getByText('Bitbucket')).toBeTruthy();
    expect(within(unavailable).getByText('Teamwork Graph')).toBeTruthy();

    const notEvaluated = screen.getByLabelText('Not-evaluated items');
    expect(
      within(notEvaluated).getByText(
        'All active risk rules had complete evidence for the collected context.',
      ),
    ).toBeTruthy();
    expect(within(notEvaluated).queryByText(/All active Jira rules/)).toBeNull();
  });

  it('keeps the not-evaluated empty state accurate when Jira and Confluence are collected while other sources stay unavailable', () => {
    render(
      <ConfidenceHeader
        report={{
          ...sampleReport,
          deductions: [],
          confidenceScore: 100,
          totalDeductions: 0,
          clamped: false,
          ruleSummaries: [
            {
              ruleId: 'unresolved-release-blocker',
              label: 'Open release blockers (label)',
              evaluatedCount: 2,
              notEvaluatedCount: 0,
              findingCount: 0,
            },
            {
              ruleId: 'stale-requirement',
              label: 'Stale requirement pages',
              evaluatedCount: 1,
              notEvaluatedCount: 0,
              findingCount: 0,
            },
          ],
          notEvaluatedItems: [],
          unavailableSources: [
            {
              source: 'bitbucket',
              label: 'Bitbucket',
              state: 'unavailable',
              message: 'Bitbucket pull requests are not connected.',
            },
            {
              source: 'teamworkGraph',
              label: 'Teamwork Graph',
              state: 'unavailable',
              message: 'Teamwork Graph is not approved.',
            },
          ],
          isPartialAssessment: true,
        }}
      />,
    );

    expect(
      screen.getByText(
        'Partial assessment: derived only from the collected context. Some sources remain unavailable.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('No deductions from evaluated risk rules.')).toBeTruthy();
    const unavailable = screen.getByLabelText('Unavailable evidence');
    expect(within(unavailable).queryByText('Confluence')).toBeNull();
    expect(within(unavailable).getByText('Bitbucket')).toBeTruthy();
    expect(within(unavailable).getByText('Teamwork Graph')).toBeTruthy();

    const notEvaluated = screen.getByLabelText('Not-evaluated items');
    expect(
      within(notEvaluated).getByText(
        'All active risk rules had complete evidence for the collected context.',
      ),
    ).toBeTruthy();
    expect(within(notEvaluated).queryByText(/All active Jira rules/)).toBeNull();
  });

  it('renders the disclosure instead of the complete-evidence empty state when items remain not evaluated', async () => {
    render(
      <ConfidenceHeader
        report={{
          ...sampleReport,
          notEvaluatedItems: [
            {
              ruleId: 'stale-requirement',
              scope: 'Confluence page 229702',
              reason: 'Referenced Confluence page has not been collected yet.',
            },
          ],
        }}
      />,
    );

    const notEvaluated = screen.getByLabelText('Not-evaluated items');
    expect(
      within(notEvaluated).queryByText(
        'All active risk rules had complete evidence for the collected context.',
      ),
    ).toBeNull();
    await userEvent.click(within(notEvaluated).getByText(/1 item could not be evaluated/));
    expect(
      within(notEvaluated).getByText(/Referenced Confluence page has not been collected yet/),
    ).toBeTruthy();
  });

  it('keeps partial-assessment wording accurate when only not-evaluated items remain', () => {
    render(
      <ConfidenceHeader
        report={{
          ...sampleReport,
          confidenceScore: 100,
          totalDeductions: 0,
          clamped: false,
          deductions: [],
          unavailableSources: [],
          notEvaluatedItems: [
            {
              ruleId: 'unresolved-linked-blocker',
              scope: 'PAY-1 -> EXT-9',
              reason: 'Linked blocker EXT-9 is outside the collected release context.',
            },
          ],
          isPartialAssessment: true,
        }}
      />,
    );

    expect(
      screen.getByText(
        'Partial assessment: derived only from the collected context. Some items could not be evaluated.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('No deductions from evaluated risk rules.')).toBeTruthy();
    expect(screen.getByText('All configured context sources were available.')).toBeTruthy();
  });
});
