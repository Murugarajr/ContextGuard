// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DecisionDriftPanel } from '../../src/frontend/components/DecisionDriftPanel';
import { extractConfluenceStructuredMetadata } from '../../src/shared/context/adfMetadata';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

afterEach(cleanup);

const collectedAt = '2026-12-07T14:00:00.000Z';

describe('DecisionDriftPanel', () => {
  it('explicitly warns when Confluence is not collected and never claims no drift', async () => {
    const pay1 = {
      ...blockerIssue,
      descriptionReferences: referencesFor(document(textLink(pageUrl('229702')))),
    };
    const context = assembleReleaseContext({ ...blockerContext, issues: [pay1] });
    const report = evaluateReleaseRisk(context);

    render(<DecisionDriftPanel report={report} context={context} openEvidence={vi.fn()} />);
    const panel = screen.getByRole('region', { name: 'Decision drift check' });
    expect(within(panel).getByText(/0 evaluated · 1 not evaluated/)).toBeTruthy();
    expect(
      within(panel).getByText(
        /Confluence pages and Teamwork Graph dependencies have not been collected/,
      ),
    ).toBeTruthy();
    expect(within(panel).queryByText(/No deterministic decision/)).toBeNull();
    await userEvent.click(within(panel).getByText(/Decision drift not evaluated: 1 item/));
    expect(within(panel).getByText(/Confluence page 229702/)).toBeTruthy();
  });

  it('renders drift RiskCards, cue provenance, version history disclosures, and clickable Jira/Confluence evidence links', async () => {
    const openEvidence = vi.fn();
    const pay1 = {
      ...blockerIssue,
      labels: { state: 'available' as const, value: [] },
      descriptionReferences: referencesFor(document(textLink(pageUrl('229702')))),
    };
    const meta = extractConfluenceStructuredMetadata(
      document({
        type: 'paragraph',
        content: [{ type: 'status', attrs: { text: 'Superseded', color: 'Red' } }],
      }),
    );
    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt,
      totalReferences: 1,
      fetchedCount: 1,
      cappedCount: 0,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates: [
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
          data: {
            title: { state: 'available', value: 'ADR-02: Async Refunds' },
            version: { state: 'available', value: 2 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-12-07T12:00:00.000Z' },
            content: { state: 'available', text: 'Use ADR-05.', reasons: [] },
            classification: 'unverified',
            structuredMetadata: meta,
          },
          labels: { state: 'not-requested' },
          versions: {
            state: 'available',
            items: [
              {
                number: 2,
                createdAt: { state: 'available', value: '2026-12-07T12:00:00.000Z' },
                statusCue: 'superseded',
                statusCueText: 'Version note: Superseded',
              },
              { number: 1, createdAt: { state: 'available', value: '2026-12-07T08:00:00.000Z' } },
            ],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
            reasons: [],
          },
        },
      ],
    });

    const context = assembleReleaseContext({ ...blockerContext, issues: [pay1] }, { confluence });
    const report = evaluateReleaseRisk(context);

    render(<DecisionDriftPanel report={report} context={context} openEvidence={openEvidence} />);
    const panel = screen.getByRole('region', { name: 'Decision drift check' });
    expect(
      within(panel).getByRole('heading', {
        name: 'Superseded or deprecated decision referenced: ADR-02: Async Refunds (229702)',
      }),
    ).toBeTruthy();
    expect(within(panel).getByText('−15 pts')).toBeTruthy();
    expect(within(panel).getByText(/v2, modified 2026-12-07T12:00:00.000Z/)).toBeTruthy();
    expect(within(panel).getAllByText(/Page status macro/).length).toBeGreaterThanOrEqual(2);

    await userEvent.click(
      within(panel).getByText(/Cue provenance and version history \(1 page inspected\)/),
    );
    expect(
      within(panel).getByText(/Confluence page classification remains unverified/),
    ).toBeTruthy();
    expect(within(panel).getByText(/Drift basis: decision/)).toBeTruthy();
    expect(
      within(panel).getAllByText(
        /Explicit status marker first recorded in v2 \(2026-12-07T12:00:00.000Z\)/,
      ).length,
    ).toBeGreaterThanOrEqual(2);

    await userEvent.click(within(panel).getByRole('button', { name: 'View evidence for 229702' }));
    expect(openEvidence).toHaveBeenCalledWith(
      '/wiki/pages/viewpage.action?pageId=229702',
      '229702',
    );
    await userEvent.click(within(panel).getByRole('button', { name: 'View evidence for PAY-1' }));
    expect(openEvidence).toHaveBeenCalledWith('/browse/PAY-1', 'PAY-1');
  });

  it('discloses partial version history under Decision drift not evaluated', async () => {
    const pay1 = {
      ...blockerIssue,
      descriptionReferences: referencesFor(document(textLink(pageUrl('229702')))),
    };
    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt,
      totalReferences: 1,
      fetchedCount: 1,
      cappedCount: 0,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates: [
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
          data: {
            title: { state: 'available', value: 'ADR-04: Clean Draft' },
            version: { state: 'available', value: 1 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-12-07T09:00:00.000Z' },
            content: { state: 'available', text: '## Decision\nClean draft.', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: {
            state: 'partial',
            items: [
              { number: 1, createdAt: { state: 'available', value: '2026-12-07T09:00:00.000Z' } },
            ],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: true, scope: 'visible-page-versions' },
            reasons: ['pagination-unavailable'],
          },
        },
      ],
    });

    const context = assembleReleaseContext({ ...blockerContext, issues: [pay1] }, { confluence });
    const report = evaluateReleaseRisk(context);
    render(<DecisionDriftPanel report={report} context={context} openEvidence={vi.fn()} />);
    const panel = screen.getByRole('region', { name: 'Decision drift check' });
    expect(within(panel).getByText(/0 evaluated · 1 not evaluated/)).toBeTruthy();
    await userEvent.click(within(panel).getByText(/Decision drift not evaluated: 1 item/));
    expect(within(panel).getByText(/Confluence version history is partial/)).toBeTruthy();
  });
});
