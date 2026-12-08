// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RiskCard, riskFindingDomId } from '../../src/frontend/components/RiskCard';
import {
  SuppressedStaleMatches,
  suppressedStaleSummary,
} from '../../src/frontend/components/SuppressedStaleMatches';
import type { RiskFinding, SuppressedFinding } from '../../src/shared/types/risk';

afterEach(cleanup);

const detectedAt = '2026-12-08T19:00:00.000Z';

function staleFinding(pageId: string, title: string): RiskFinding {
  return {
    id: `stale-requirement:${pageId}`,
    ruleId: 'stale-requirement',
    type: 'stale-requirement',
    severity: 'medium',
    title: `Stale requirement page: ${title} (${pageId})`,
    explanation: `Confluence page ${pageId} (v3) was modified (2026-12-08T18:54:42.979Z) after Done issue PAY-166 was last updated (2026-12-08T18:54:13.304Z).`,
    evidence: [
      {
        id: `confluence:${pageId}`,
        source: 'confluence',
        type: 'confluence-page',
        label: title,
        objectKey: pageId,
        url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
        collectedAt: detectedAt,
        sourceVersion: 3,
      },
      {
        id: 'jira:10188',
        source: 'jira',
        type: 'jira-issue',
        label: 'PAY-166',
        objectKey: 'PAY-166',
        url: '/browse/PAY-166',
        collectedAt: detectedAt,
      },
    ],
    affectedObjects: [pageId, 'PAY-166'],
    recommendedAction: `Review Confluence page ${pageId}.`,
    scoreImpact: 5,
    detectedAt,
  };
}

function driftFinding(pageId: string, title: string): RiskFinding {
  return {
    id: `decision-changed-after-work:${pageId}`,
    ruleId: 'decision-changed-after-work',
    type: 'decision-drift',
    severity: 'medium',
    title: `Decision or specification changed after work began: ${title} (${pageId})`,
    explanation: 'Explicit decision page changed after work began.',
    evidence: [],
    affectedObjects: [title, 'PAY-164'],
    recommendedAction: 'Review the edits.',
    scoreImpact: 10,
    detectedAt,
  };
}

function suppressed(pageId: string, title: string): SuppressedFinding {
  const stronger = driftFinding(pageId, title);
  return {
    finding: staleFinding(pageId, title),
    pageId,
    pageTitle: title,
    suppressedBy: {
      id: stronger.id,
      ruleId: stronger.ruleId,
      title: stronger.title,
      scoreImpact: stronger.scoreImpact,
    },
  };
}

const ADR_80 = suppressed('4456449', 'ADR-80 Multi-Issue Drift Regression Check');
const ADR_81 = suppressed('4259867', 'ADR-81 Single-Issue Drift Regression Check');

describe('SuppressedStaleMatches', () => {
  it('uses singular and plural wording', () => {
    expect(suppressedStaleSummary(1)).toBe(
      '1 stale requirement match was suppressed because a stronger decision-change finding applies to the same page.',
    );
    expect(suppressedStaleSummary(2)).toBe(
      '2 stale requirement matches were suppressed because stronger decision-change findings apply to the same pages.',
    );
  });

  it('renders nothing when no stale match was suppressed', () => {
    const { container } = render(<SuppressedStaleMatches items={[]} openEvidence={vi.fn()} />);
    expect(container.innerHTML).toBe('');
  });

  it('discloses one suppressed match with its page link, evidence and the stronger finding', async () => {
    const openEvidence = vi.fn();
    render(<SuppressedStaleMatches items={[ADR_80]} openEvidence={openEvidence} />);
    const note = screen.getByRole('note', { name: 'Suppressed stale requirement matches' });
    expect(note.textContent).toContain(suppressedStaleSummary(1));
    expect(note.textContent).toContain('not counted twice');
    const items = within(note).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    const text = items[0]!.textContent ?? '';
    expect(text).toContain('ADR-80 Multi-Issue Drift Regression Check (4456449) · v3');
    expect(text).toContain('Stale match: Confluence page 4456449 (v3) was modified');
    expect(text).toContain('after Done issue PAY-166 was last updated');
    expect(text).toContain('Not deducted (−5 pts).');
    expect(text).toContain(
      'Covered by Decision or specification changed after work began: ADR-80 Multi-Issue Drift Regression Check (4456449) (−10 pts).',
    );

    await userEvent.click(
      within(note).getByRole('button', {
        name: 'ADR-80 Multi-Issue Drift Regression Check (4456449)',
      }),
    );
    expect(openEvidence).toHaveBeenCalledWith(
      '/wiki/pages/viewpage.action?pageId=4456449',
      'ADR-80 Multi-Issue Drift Regression Check (4456449)',
    );
  });

  it('discloses each of multiple suppressed matches with plural wording', () => {
    render(<SuppressedStaleMatches items={[ADR_80, ADR_81]} openEvidence={vi.fn()} />);
    const note = screen.getByRole('note', { name: 'Suppressed stale requirement matches' });
    expect(note.textContent).toContain(suppressedStaleSummary(2));
    const items = within(note).getAllByRole('listitem');
    expect(items.map((item) => item.textContent?.split(' · ')[0])).toEqual([
      'ADR-80 Multi-Issue Drift Regression Check (4456449)',
      'ADR-81 Single-Issue Drift Regression Check (4259867)',
    ]);
  });

  it('moves focus to the stronger decision-change finding when its link is used', async () => {
    const drift = driftFinding(ADR_80.pageId, ADR_80.pageTitle!);
    render(
      <>
        <SuppressedStaleMatches items={[ADR_80]} openEvidence={vi.fn()} />
        <ul>
          <RiskCard finding={drift} openEvidence={vi.fn()} />
        </ul>
      </>,
    );
    const card = document.getElementById(riskFindingDomId(drift.id));
    expect(card).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: drift.title }));
    expect(document.activeElement).toBe(card);
  });

  it('falls back to plain text when the page has no evidence URL', () => {
    const item: SuppressedFinding = {
      ...ADR_80,
      finding: { ...ADR_80.finding, evidence: [] },
    };
    render(<SuppressedStaleMatches items={[item]} openEvidence={vi.fn()} />);
    expect(
      screen.queryByRole('button', { name: 'ADR-80 Multi-Issue Drift Regression Check (4456449)' }),
    ).toBeNull();
    expect(screen.getByRole('listitem').textContent).toContain(
      'ADR-80 Multi-Issue Drift Regression Check (4456449) — Stale match:',
    );
  });
});
