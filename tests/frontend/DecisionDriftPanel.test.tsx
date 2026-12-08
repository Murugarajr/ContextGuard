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

  it('discloses a not-evaluated partial history page once under Version history limitations', () => {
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
    // Rule summary totals are unchanged: the history item still counts as not evaluated.
    expect(within(panel).getByText(/0 evaluated · 1 not evaluated/)).toBeTruthy();

    const note = within(panel).getByRole('note', { name: 'Version history limitations' });
    expect(
      within(note).getByText(/Version history limitations \(1 page · 1 not evaluated\)/),
    ).toBeTruthy();
    expect(
      within(note).getByText(
        'Not evaluated: Confluence version history is partial (pagination-unavailable); complete version timeline could not be verified.',
      ),
    ).toBeTruthy();
    expect(within(note).queryByText(/Evaluated with available evidence/)).toBeNull();
    // Shown once, visibly, and not repeated in the collapsed generic not-evaluated list.
    expect(within(panel).getAllByText(/Confluence version history is partial/)).toHaveLength(1);
    expect(within(panel).queryByText(/Decision drift not evaluated:/)).toBeNull();
    // The release-wide not-evaluated list (ConfidenceHeader) still receives the fail-closed item.
    expect(report.notEvaluatedItems).toContainEqual(
      expect.objectContaining({ basis: 'version-history', targetId: '229702' }),
    );
  });
});

describe('DecisionDriftPanel version history limitations', () => {
  const at = (value: string) => ({ state: 'available' as const, value });
  const inProgress = (id: string, key: string, pageId: string, updatedAt: string) => ({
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
  type Versions = Parameters<typeof toConfluenceSourceResult>[0] extends infer R
    ? R extends { pageStates: (infer S)[] }
      ? S extends { state: 'collected'; versions: infer V }
        ? V
        : never
      : never
    : never;
  const page = (
    pageId: string,
    title: string,
    issues: ReturnType<typeof inProgress>[],
    versions: Versions,
    data: { version?: number; modifiedAt?: string } = {},
  ) => ({
    state: 'collected' as const,
    pageId,
    url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
    referencedBy: issues.map((issue) => ({
      issueId: issue.id,
      issueKey: issue.key,
      issueUrl: issue.url,
      collectedAt,
    })),
    collectedAt,
    data: {
      title: at(title),
      version:
        data.version === undefined
          ? { state: 'unavailable' as const, reason: 'missing' as const }
          : { state: 'available' as const, value: data.version },
      ownerId: at('owner-1'),
      modifiedAt: at(data.modifiedAt ?? '2026-12-08T15:48:28.421Z'),
      content: { state: 'available' as const, text: '## Decision\nUse backoff.', reasons: [] },
      classification: 'unverified' as const,
    },
    labels: { state: 'not-requested' as const },
    versions,
  });
  const render2 = (
    issues: ReturnType<typeof inProgress>[],
    pageStates: ReturnType<typeof page>[],
  ) => {
    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt,
      totalReferences: pageStates.length,
      fetchedCount: pageStates.length,
      cappedCount: 0,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates,
    });
    const context = assembleReleaseContext({ ...blockerContext, issues }, { confluence });
    const report = evaluateReleaseRisk(context);
    render(<DecisionDriftPanel report={report} context={context} openEvidence={vi.fn()} />);
    return { report, panel: screen.getByRole('region', { name: 'Decision drift check' }) };
  };
  const partialHistory: Versions = {
    state: 'partial',
    items: [{ number: 3, createdAt: at('2026-12-08T15:48:28.421Z') }],
    evidence: [],
    coverage: { pagesRetrieved: 1, hasMore: true, scope: 'visible-page-versions' },
    reasons: ['page-limit-reached'],
  };

  it('groups an evaluated finding and its not-evaluated history note for the same page without repeating the cause', () => {
    const pay158 = inProgress('158', 'PAY-158', '3964962', '2026-12-08T12:22:19.416Z');
    const pay159 = inProgress('159', 'PAY-159', '3964962', '2026-12-08T12:26:25.884Z');
    const { report, panel } = render2(
      [pay158, pay159],
      [
        page('3964962', 'ADR-63 Settlement Retry Policy', [pay158, pay159], partialHistory, {
          version: 3,
        }),
      ],
    );

    // Scoring is unchanged: one medium −10 finding, plus the page-level not-evaluated item.
    expect(report.confidenceScore).toBe(90);
    expect(within(panel).getByText(/1 evaluated · 1 not evaluated/)).toBeTruthy();

    // The RiskCard keeps evidence links, page version, and per-issue partial-history markers…
    expect(
      within(panel).getByRole('heading', {
        name: 'Decision or specification changed after work began: ADR-63 Settlement Retry Policy (3964962)',
      }),
    ).toBeTruthy();
    expect(within(panel).getByText('−10 pts')).toBeTruthy();
    expect(
      within(panel).getByText(
        /reached v3 .*PAY-158 last updated at 2026-12-08T12:22:19\.416Z \(post-work version observed in partial history: v3\); PAY-159 last updated at 2026-12-08T12:26:25\.884Z \(post-work version observed in partial history: v3\)\./,
      ),
    ).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'View evidence for 3964962' })).toBeTruthy();
    expect(within(panel).getByRole('button', { name: 'View evidence for PAY-158' })).toBeTruthy();

    // …while the page-level cause is stated exactly once, in the grouped note.
    expect(within(panel).getAllByText(/Confluence version history is partial/)).toHaveLength(1);
    const note = within(panel).getByRole('note', { name: 'Version history limitations' });
    expect(within(note).getByText(/\(1 page · 1 not evaluated\)/)).toBeTruthy();
    expect(within(note).getByText('ADR-63 Settlement Retry Policy (3964962)')).toBeTruthy();
    expect(within(note).getByText(/· v3/)).toBeTruthy();
    expect(
      within(note).getByText(
        'Not evaluated: Confluence version history is partial (page-limit-reached); complete version timeline could not be verified.',
      ),
    ).toBeTruthy();
    expect(
      within(note).getByText(
        /Evaluated with available evidence: Decision or specification changed after work began: ADR-63 Settlement Retry Policy \(3964962\) \(\s*−10\s*pts\) — post-work version lists may be incomplete/,
      ),
    ).toBeTruthy();
    expect(within(panel).queryByText(/Decision drift not evaluated:/)).toBeNull();
  });

  it('shows the limitation note once for evaluated-only limitations (untimed entries) with no not-evaluated line', () => {
    const pay158 = inProgress('158', 'PAY-158', '3964962', '2026-12-08T12:22:19.416Z');
    const { report, panel } = render2(
      [pay158],
      [
        page(
          '3964962',
          'ADR-63 Settlement Retry Policy',
          [pay158],
          {
            state: 'available',
            items: [
              { number: 3, createdAt: at('2026-12-08T15:48:28.421Z') },
              { number: 2, createdAt: { state: 'unavailable', reason: 'missing' } },
              { number: 1, createdAt: at('2026-12-08T12:16:06.420Z') },
            ],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
            reasons: [],
          },
          { version: 3 },
        ),
      ],
    );

    expect(
      report.ruleSummaries.find((item) => item.ruleId === 'decision-drift')?.notEvaluatedCount,
    ).toBe(0);
    const note = within(panel).getByRole('note', { name: 'Version history limitations' });
    expect(within(note).getByText(/Version history limitations \(1 page\)/)).toBeTruthy();
    expect(within(note).queryByText(/Not evaluated:/)).toBeNull();
    expect(within(panel).getAllByText(/lacks a valid timestamp/)).toHaveLength(1);
    expect(
      within(note).getByText(/Evaluated with available evidence: .*\(\s*−10\s*pts\)$/),
    ).toBeTruthy();
  });

  it('keeps unrelated not-evaluated items in the generic list while grouping history items, preserving totals', async () => {
    const pay158 = inProgress('158', 'PAY-158', '3964962', '2026-12-08T12:22:19.416Z');
    const pay160 = inProgress('160', 'PAY-160', '4292609', '2026-12-08T12:22:19.416Z');
    const { report, panel } = render2(
      [pay158, pay160],
      [
        page('3964962', 'ADR-63 Settlement Retry Policy', [pay158], partialHistory, { version: 3 }),
        page('4292609', 'ADR-70 Missing Version Check', [pay160], { state: 'not-requested' }),
      ],
    );

    const driftSummary = report.ruleSummaries.find((item) => item.ruleId === 'decision-drift');
    expect(driftSummary?.notEvaluatedCount).toBe(2);
    expect(within(panel).getByText(/1 evaluated · 2 not evaluated/)).toBeTruthy();
    const note = within(panel).getByRole('note', { name: 'Version history limitations' });
    expect(within(note).getByText(/\(1 page · 1 not evaluated\)/)).toBeTruthy();
    expect(within(note).queryByText(/ADR-70 Missing Version Check/)).toBeNull();

    await userEvent.click(within(panel).getByText(/Decision drift not evaluated: 1 item/));
    expect(
      within(panel).getByText(
        /ADR-70 Missing Version Check \(4292609\): Confluence page version or modification timestamp is unavailable/,
      ),
    ).toBeTruthy();
  });

  it('does not show a version history limitations note when history is complete', () => {
    const pay158 = inProgress('158', 'PAY-158', '3964962', '2026-12-08T12:22:19.416Z');
    const { panel } = render2(
      [pay158],
      [
        page(
          '3964962',
          'ADR-63 Settlement Retry Policy',
          [pay158],
          {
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
          { version: 3 },
        ),
      ],
    );

    expect(within(panel).getByText('−10 pts')).toBeTruthy();
    expect(within(panel).queryByRole('note', { name: 'Version history limitations' })).toBeNull();
    expect(within(panel).queryByText(/may be incomplete|could not be determined/)).toBeNull();
    expect(within(panel).queryByText(/Decision drift not evaluated:/)).toBeNull();
  });
});
