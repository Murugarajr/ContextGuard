// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RiskCard, riskFindingDomId } from '../../src/frontend/components/RiskCard';
import {
  SuppressedStaleMatches,
  suppressedStaleRationale,
  suppressedStaleSummary,
} from '../../src/frontend/components/SuppressedStaleMatches';
import {
  FINDING_HIGHLIGHT_ATTR,
  FINDING_HIGHLIGHT_MS,
  revealFinding,
} from '../../src/frontend/components/revealFinding';
import type { RiskFinding, SuppressedFinding } from '../../src/shared/types/risk';

// jsdom implements neither scrolling API; both are stubbed so calls can be asserted.
const scrollIntoView = vi.fn();
let windowScrollTo: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
  windowScrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  scrollIntoView.mockReset();
});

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
    expect(suppressedStaleRationale(1)).toBe(
      'The stale match is not deducted so the same page change is not counted twice; the decision-change deduction applies instead.',
    );
    expect(suppressedStaleRationale(2)).toBe(
      'The stale matches are not deducted so the same page changes are not counted twice; the decision-change deductions apply instead.',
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
    expect(note.textContent).toContain(
      `${suppressedStaleSummary(1)} ${suppressedStaleRationale(1)}`,
    );
    expect(note.textContent).not.toContain('matches are not deducted');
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
    // Every sentence agrees in number: no singular rationale under a plural headline.
    expect(note.textContent).toContain(
      `${suppressedStaleSummary(2)} ${suppressedStaleRationale(2)}`,
    );
    expect(note.textContent).not.toContain('The stale match is not deducted');
    expect(note.textContent).toContain('Not deducted (−5 pts).');
    const items = within(note).getAllByRole('listitem');
    expect(items.map((item) => item.textContent?.split(' · ')[0])).toEqual([
      'ADR-80 Multi-Issue Drift Regression Check (4456449)',
      'ADR-81 Single-Issue Drift Regression Check (4259867)',
    ]);
  });

  function renderWithCards(items: SuppressedFinding[]) {
    const cards = items.map((item) => driftFinding(item.pageId, item.pageTitle!));
    render(
      <>
        <SuppressedStaleMatches items={items} openEvidence={vi.fn()} />
        <ul>
          {cards.map((finding) => (
            <RiskCard key={finding.id} finding={finding} openEvidence={vi.fn()} />
          ))}
        </ul>
      </>,
    );
    return cards.map((finding) => ({
      finding,
      card: document.getElementById(riskFindingDomId(finding.id))!,
    }));
  }

  it('moves focus to the covering finding, highlights it, and announces the move', () => {
    const { finding, card } = renderWithCards([ADR_80])[0]!;
    fireEvent.click(screen.getByRole('button', { name: finding.title }));
    expect(document.activeElement).toBe(card);
    expect(card.getAttribute(FINDING_HIGHLIGHT_ATTR)).toBe('true');
    expect(screen.getByRole('status').textContent).toBe(`Moved to finding: ${finding.title}.`);
  });

  it('scrolls only within the app document, never through scrollIntoView', () => {
    const { finding, card } = renderWithCards([ADR_80])[0]!;
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({ top: 640 } as DOMRect);
    fireEvent.click(screen.getByRole('button', { name: finding.title }));
    // scrollIntoView would also scroll the host Jira page that embeds the app iframe.
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(windowScrollTo).toHaveBeenCalledTimes(1);
    expect(windowScrollTo).toHaveBeenCalledWith({ top: 640 - 16, behavior: 'smooth' });
  });

  it('scrolls the nearest scrollable app container instead of the window when one exists', () => {
    render(
      <div data-testid="scroller" style={{ overflowY: 'auto' }}>
        <ul>
          <RiskCard finding={driftFinding('1', 'Page one')} openEvidence={vi.fn()} />
        </ul>
      </div>,
    );
    const scroller = screen.getByTestId('scroller');
    Object.defineProperty(scroller, 'scrollHeight', { value: 2000 });
    Object.defineProperty(scroller, 'clientHeight', { value: 500 });
    scroller.scrollTop = 100;
    scroller.scrollTo = vi.fn();
    vi.spyOn(scroller, 'getBoundingClientRect').mockReturnValue({ top: 50 } as DOMRect);
    const card = document.getElementById(riskFindingDomId('decision-changed-after-work:1'))!;
    vi.spyOn(card, 'getBoundingClientRect').mockReturnValue({ top: 450 } as DOMRect);

    expect(revealFinding('decision-changed-after-work:1')).toBe(true);
    expect(scroller.scrollTo).toHaveBeenCalledWith({
      top: 450 - 50 + 100 - 16,
      behavior: 'smooth',
    });
    expect(windowScrollTo).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('uses instant scrolling when the user prefers reduced motion', () => {
    vi.stubGlobal(
      'matchMedia',
      (query: string) => ({ matches: query.includes('reduce') }) as MediaQueryList,
    );
    const { finding } = renderWithCards([ADR_80])[0]!;
    fireEvent.click(screen.getByRole('button', { name: finding.title }));
    expect(windowScrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
  });

  it('clears the highlight automatically after a short period, keeping focus', () => {
    vi.useFakeTimers();
    const { finding, card } = renderWithCards([ADR_80])[0]!;
    fireEvent.click(screen.getByRole('button', { name: finding.title }));
    act(() => vi.advanceTimersByTime(FINDING_HIGHLIGHT_MS - 1));
    expect(card.getAttribute(FINDING_HIGHLIGHT_ATTR)).toBe('true');
    act(() => vi.advanceTimersByTime(1));
    expect(card.hasAttribute(FINDING_HIGHLIGHT_ATTR)).toBe(false);
    expect(document.activeElement).toBe(card);
  });

  it.each([
    ['a pointer press', () => fireEvent.pointerDown(document.body)],
    ['a key press', () => fireEvent.keyDown(document.body, { key: 'ArrowDown' })],
    ['focus leaving the card', () => (document.activeElement as HTMLElement).blur()],
  ])('clears the highlight on %s', (_label, interact) => {
    const { finding, card } = renderWithCards([ADR_80])[0]!;
    fireEvent.click(screen.getByRole('button', { name: finding.title }));
    expect(card.getAttribute(FINDING_HIGHLIGHT_ATTR)).toBe('true');
    act(() => interact());
    expect(card.hasAttribute(FINDING_HIGHLIGHT_ATTR)).toBe(false);
  });

  it('moves the highlight between findings when several matches are suppressed', () => {
    const [first, second] = renderWithCards([ADR_80, ADR_81]);
    fireEvent.click(screen.getByRole('button', { name: first!.finding.title }));
    expect(first!.card.getAttribute(FINDING_HIGHLIGHT_ATTR)).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: second!.finding.title }));
    expect(first!.card.hasAttribute(FINDING_HIGHLIGHT_ATTR)).toBe(false);
    expect(second!.card.getAttribute(FINDING_HIGHLIGHT_ATTR)).toBe('true');
    expect(document.activeElement).toBe(second!.card);
    expect(document.querySelectorAll(`[${FINDING_HIGHLIGHT_ATTR}]`)).toHaveLength(1);
  });

  it('announces when the covering finding is not rendered, without scrolling', () => {
    render(<SuppressedStaleMatches items={[ADR_80]} openEvidence={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: ADR_80.suppressedBy.title }));
    expect(screen.getByRole('status').textContent).toBe(
      `Finding not shown: ${ADR_80.suppressedBy.title}.`,
    );
    expect(windowScrollTo).not.toHaveBeenCalled();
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
