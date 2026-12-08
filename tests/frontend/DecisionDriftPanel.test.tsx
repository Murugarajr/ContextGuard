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

  it('renders plural multi-issue changed-after-work explanations and per-issue post-work versions', async () => {
    const pageId = '3964962';
    const inProgress = (id: string, key: string, updatedAt: string) => ({
      ...blockerIssue,
      id,
      key,
      url: `/browse/${key}`,
      status: 'In Progress',
      statusCategory: 'indeterminate' as const,
      labels: { state: 'available' as const, value: [] },
      updatedAt,
      descriptionReferences: referencesFor(document(textLink(pageUrl(pageId)))),
    });
    const pay158 = inProgress('158', 'PAY-158', '2026-12-08T12:22:19.416Z');
    const pay159 = inProgress('159', 'PAY-159', '2026-12-08T12:26:25.884Z');
    const at = (value: string) => ({ state: 'available' as const, value });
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
          pageId,
          url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
          referencedBy: [pay158, pay159].map((issue) => ({
            issueId: issue.id,
            issueKey: issue.key,
            issueUrl: issue.url,
            collectedAt,
          })),
          collectedAt,
          data: {
            title: at('ADR-63 Settlement Retry Policy'),
            version: { state: 'available', value: 3 },
            ownerId: at('owner-1'),
            modifiedAt: at('2026-12-08T15:48:28.421Z'),
            content: { state: 'available', text: '## Decision\nUse backoff.', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: {
            state: 'available',
            items: [
              { number: 3, createdAt: at('2026-12-08T15:48:28.421Z') },
              { number: 2, createdAt: at('2026-12-08T12:23:58.675Z') },
              { number: 1, createdAt: at('2026-12-08T12:16:06.420Z') },
            ],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
            reasons: [],
          },
        },
      ],
    });

    const context = assembleReleaseContext(
      { ...blockerContext, issues: [pay158, pay159] },
      { confluence },
    );
    const report = evaluateReleaseRisk(context);

    render(<DecisionDriftPanel report={report} context={context} openEvidence={vi.fn()} />);
    const panel = screen.getByRole('region', { name: 'Decision drift check' });
    expect(within(panel).getByText('−10 pts')).toBeTruthy();
    expect(
      within(panel).getByText(
        /In Progress issues PAY-158 and PAY-159 were last updated before the page change\. PAY-158 last updated at 2026-12-08T12:22:19\.416Z \(post-work versions: v2, v3\); PAY-159 last updated at 2026-12-08T12:26:25\.884Z \(post-work version: v3\)\./,
      ),
    ).toBeTruthy();
    expect(within(panel).queryByText(/was last updated \(PAY-158 at/)).toBeNull();

    await userEvent.click(
      within(panel).getByText(/Cue provenance and version history \(1 page inspected\)/),
    );
    expect(
      within(panel).getByText(/Post-work versions by issue: PAY-158: v2, v3; PAY-159: v3\./),
    ).toBeTruthy();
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
