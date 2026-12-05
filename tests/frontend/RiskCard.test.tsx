// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RiskCard } from '../../src/frontend/components/RiskCard';
import type { RiskFinding } from '../../src/shared/types/risk';

afterEach(cleanup);

const finding: RiskFinding = {
  id: 'missing-acceptance-criteria:101',
  ruleId: 'missing-acceptance-criteria',
  type: 'acceptance-criteria',
  severity: 'medium',
  title: 'Missing acceptance criteria: PAY-1',
  explanation: 'No explicit "Acceptance criteria" heading was found in PAY-1.',
  evidence: [
    {
      id: 'jira:101',
      source: 'jira',
      type: 'jira-issue',
      label: 'PAY-1',
      objectKey: 'PAY-1',
      url: '/browse/PAY-1',
      collectedAt: '2026-11-04T12:00:00.000Z',
    },
  ],
  affectedObjects: ['PAY-1'],
  recommendedAction: 'Ask the owner of PAY-1 to add testable acceptance criteria.',
  scoreImpact: 5,
  detectedAt: '2026-11-04T12:00:00.000Z',
};

describe('RiskCard', () => {
  it('renders finding details, score impact, and clickable evidence links', async () => {
    const openEvidence = vi.fn();
    render(
      <ul>
        <RiskCard finding={finding} openEvidence={openEvidence} />
      </ul>,
    );

    expect(
      screen.getByRole('heading', { name: 'Missing acceptance criteria: PAY-1' }),
    ).toBeTruthy();
    expect(screen.getByText('−5 pts')).toBeTruthy();
    expect(screen.getByText(/Severity: medium/)).toBeTruthy();
    expect(screen.getByText(/Affected: PAY-1/)).toBeTruthy();
    expect(screen.getByText(/Recommended action: Ask the owner of PAY-1/)).toBeTruthy();
    expect(document.querySelector('time')?.dateTime).toBe(finding.detectedAt);

    await userEvent.click(screen.getByRole('button', { name: 'View evidence for PAY-1' }));
    expect(openEvidence).toHaveBeenCalledExactlyOnceWith('/browse/PAY-1', 'PAY-1');
  });
});
