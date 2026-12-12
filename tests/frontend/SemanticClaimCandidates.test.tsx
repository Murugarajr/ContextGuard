// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import {
  SemanticClaimCandidates,
  truncationText,
} from '../../src/frontend/components/SemanticClaimCandidates';
import { claimEvidenceKey } from '../../src/frontend/hooks/useSemanticClaims';
import { buildClaimInput } from '../../src/shared/semantic/claimInput';
import { validateClaimOutput } from '../../src/shared/semantic/claimSchema';
import { tierClaim } from '../../src/shared/semantic/claimReview';
import type { ReleaseConfluenceResult } from '../../src/shared/types/confluence';
import type { DriftEvaluation } from '../../src/shared/types/drift';
import type { ClaimExtractionInput, PageClaimResult } from '../../src/shared/types/semanticClaims';
import {
  adrDocument,
  claimSource,
  collectedAt,
  pageDataFor,
  validReply,
} from '../fixtures/semanticClaims';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
const mockedInvoke = vi.mocked(invoke);
const release = { kind: 'version' as const, id: '42' };

beforeEach(() => mockedInvoke.mockReset());
afterEach(cleanup);

const lists = {
  labels: { state: 'not-requested' as const },
  versions: { state: 'not-requested' as const },
};
const collected = (pageId: string, title: string, version = 3) => ({
  state: 'collected' as const,
  pageId,
  url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
  referencedBy: [{ issueId: '111', issueKey: 'PAY-11', issueUrl: '/browse/PAY-11', collectedAt }],
  collectedAt,
  data: pageDataFor(adrDocument, version, title),
  ...lists,
});
function confluenceResult(
  pages = [collected('123', 'ADR-7 Refund settlement')],
  at = collectedAt,
): ReleaseConfluenceResult {
  return {
    state: 'completed',
    collectedAt: at,
    totalReferences: pages.length + 1,
    fetchedCount: pages.length,
    cappedCount: 1,
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
    pageStates: [
      ...pages,
      {
        state: 'not-collected',
        pageId: '456',
        url: '/wiki/pages/viewpage.action?pageId=456',
        referencedBy: [],
        reason: 'limit-reached',
      },
    ],
  };
}

function input(): ClaimExtractionInput {
  const built = buildClaimInput(claimSource());
  if (built.state !== 'ready') throw new Error('fixture not ready');
  return built.input;
}
function completed(claims?: unknown[]): PageClaimResult {
  const sent = input();
  const validated = validateClaimOutput(validReply(sent, claims), sent);
  if (validated.state !== 'valid') throw new Error('fixture invalid');
  return {
    state: 'completed',
    pageId: '123',
    pageVersion: 3,
    pageTitle: 'ADR-7 Refund settlement',
    pageUrl: '/wiki/pages/viewpage.action?pageId=123',
    analyzedAt: collectedAt,
    promptVersion: 'claims-prompt.v2',
    modelLabel: 'Fake test model',
    input: sent.disclosure,
    claims: validated.claims.map((claim) => tierClaim(claim, sent)),
    rejectedClaims: { 'excerpt-not-verbatim': 2 },
  };
}
const ok = (data: unknown) => ({ ok: true, data });
const configuredStatus = ok({
  state: 'configured',
  modelLabel: 'Fake test model',
  promptVersion: 'claims-prompt.v2',
});

function renderPanel(
  props: { confluence?: ReleaseConfluenceResult; driftEvaluations?: DriftEvaluation[] } = {},
) {
  const openLink = vi.fn();
  render(
    <SemanticClaimCandidates
      release={release}
      resetKey="reset-1"
      confluence={'confluence' in props ? props.confluence : confluenceResult()}
      driftEvaluations={props.driftEvaluations ?? []}
      openLink={openLink}
    />,
  );
  return { panel: screen.getByRole('region', { name: 'Semantic claim candidates' }), openLink };
}
const callsTo = (name: string) => mockedInvoke.mock.calls.filter((call) => call[0] === name);

describe('SemanticClaimCandidates', () => {
  it('never calls the backend on mount and is disabled until Confluence is collected', () => {
    const { panel } = renderPanel({ confluence: undefined });
    expect(mockedInvoke).not.toHaveBeenCalled();
    expect(within(panel).getByRole('button', { name: 'Analyze decision claims' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(within(panel).getByText(/Collect Confluence pages first/)).toBeTruthy();
    expect(within(panel).getByRole('note').textContent).toMatch(
      /AI model.*may be wrong.*do not change release confidence/,
    );
    expect(within(panel).getByText(/Model-generated · not scored/)).toBeTruthy();
  });

  it('discloses the exact scope and fails closed when no model is configured', async () => {
    mockedInvoke.mockResolvedValueOnce(
      ok({ state: 'not-configured', promptVersion: 'claims-prompt.v2' }),
    );
    const { panel } = renderPanel();
    expect(mockedInvoke).not.toHaveBeenCalled();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    const scope = await within(panel).findByRole('region', { name: 'Analysis scope' });
    expect(
      await within(scope).findByText(/no AI model has been approved and configured/),
    ).toBeTruthy();
    expect(within(scope).getByText('ADR-7 Refund settlement')).toBeTruthy();
    expect(within(scope).getByText(/page 123 · version 3/)).toBeTruthy();
    expect(within(scope).getByText(/With issues: PAY-11/)).toBeTruthy();
    expect(within(scope).getByText(/Page 456: beyond the collection cap/)).toBeTruthy();
    expect(within(scope).getByText(/Never sent: names or @mentions, emails/)).toBeTruthy();
    expect(within(scope).getByRole('button', { name: 'Send 1 page for analysis' })).toHaveProperty(
      'disabled',
      true,
    );
    expect(callsTo('getClaimAnalysisStatus')).toHaveLength(1);
    expect(callsTo('analyzeDecisionClaims')).toHaveLength(0);
  });

  it('styles candidates apart from risk findings, reserving danger for a contradiction', async () => {
    const base = JSON.parse(validReply(input())).claims[0] as Record<string, unknown>;
    const consistent = {
      ...base,
      id: 'c2',
      subject: 'Settlement',
      predicate: 'runs through',
      object: 'the batch processor',
      constraint: null,
      evidenceExcerpt: 'through the batch processor',
      relations: [
        {
          issueKey: 'PAY-11',
          relation: 'consistent',
          issueLocation: 'jira:PAY-11:ac',
          issueExcerpt: 'Refunds must be instant',
          rationale: 'Both describe the refund path.',
        },
      ],
    };
    mockedInvoke
      .mockResolvedValueOnce(configuredStatus)
      .mockResolvedValueOnce(ok(completed([base, consistent])));
    const { panel } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    const conflict = await within(panel).findByRole('listitem', {
      name: /Claim candidate: Refunds/,
    });
    const agreeing = within(panel).getByRole('listitem', { name: /Claim candidate: Settlement/ });
    expect(panel.querySelector('.finding-list')).toBeNull();
    expect(conflict.parentElement!.className).toBe('semantic-candidate-list');
    expect(conflict.getAttribute('data-conflict')).toBe('true');
    expect(agreeing.hasAttribute('data-conflict')).toBe(false);
    // Kept: AI badge, tier, verbatim quote, conflict flag and session-only review actions.
    expect(within(agreeing).getByText(/AI candidate/)).toBeTruthy();
    expect(within(agreeing).getByText(/· unscored/)).toBeTruthy();
    expect(within(agreeing).getByText(/Appears consistent/)).toBeTruthy();
    expect(within(conflict).getByText(/Possible conflict, needs review/)).toBeTruthy();
    expect(within(agreeing).getAllByRole('button').length).toBeGreaterThan(1);
    // Exactly one pair of quotation marks, supplied by the component.
    expect(conflict.querySelector('blockquote')!.textContent).toBe(
      '“Refunds settle within 5 business days”',
    );
  });

  it('discloses paragraph lines shortened at collection', async () => {
    const result = completed();
    if (result.state !== 'completed') throw new Error('fixture');
    result.input = { ...result.input, truncated: true, truncationReasons: ['prose-line-limit'] };
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(result));
    const { panel } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    expect(
      await within(panel).findByText(
        /Input truncated: some paragraph lines were longer than 240 characters and were shortened\./,
      ),
    ).toBeTruthy();
  });

  it('discloses headings and Page Properties shortened at collection in one combined note', async () => {
    const result = completed();
    if (result.state !== 'completed') throw new Error('fixture');
    result.input = {
      ...result.input,
      truncated: true,
      truncationReasons: ['heading-limit', 'prose-line-limit', 'property-limit'],
    };
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(result));
    const { panel } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    const note = (await within(panel).findByText(/Input truncated:/)).textContent!;
    expect(note).toContain(
      'Input truncated: some paragraph lines were longer than 240 characters, and some headings were longer than 160 characters, and some Page Properties rows had a value longer than 160 characters or a key longer than 60; these were shortened.',
    );
    expect(note.match(/Input truncated/g)).toHaveLength(1);
    expect(note.match(/shortened/g)).toHaveLength(1);
  });

  it('words each clipping case once and keeps other truncation reasons', () => {
    expect(truncationText(['prose-line-limit'])).toBe(
      'some paragraph lines were longer than 240 characters and were shortened',
    );
    expect(truncationText(['heading-limit'])).toBe(
      'some headings were longer than 160 characters and were shortened',
    );
    expect(truncationText(['property-limit'])).toBe(
      'some Page Properties rows had a value longer than 160 characters or a key longer than 60 and were shortened',
    );
    expect(truncationText(['property-limit', 'heading-limit'])).toBe(
      'some headings were longer than 160 characters, and some Page Properties rows had a value longer than 160 characters or a key longer than 60; these were shortened',
    );
    expect(
      truncationText(['prose-budget', 'heading-limit', 'heading-limit', 'prose-line-limit']),
    ).toBe(
      'paragraph text exceeded its character budget; some paragraph lines were longer than 240 characters, and some headings were longer than 160 characters; these were shortened',
    );
    expect(truncationText(['segment-limit'])).toBe(
      'some passages or rows exceeded per-item limits',
    );
    expect(truncationText([])).toBe('');
  });

  it('shows no truncation note when nothing was shortened', async () => {
    const result = completed();
    if (result.state !== 'completed') throw new Error('fixture');
    result.input = { ...result.input, truncated: false, truncationReasons: [] };
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(result));
    const { panel } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    await within(panel).findByRole('listitem', { name: /Claim candidate: Refunds/ });
    expect(within(panel).queryByText(/Input truncated/)).toBeNull();
  });

  it('suppresses the css-reset blockquote marks and keeps candidates off the danger list style', () => {
    const css = readFileSync(
      resolve(__dirname, '../../src/frontend/styles/global.css'),
      'utf8',
    ).replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(
      /\.semantic-quote::before,\s*\.semantic-quote::after\s*\{\s*content:\s*none;\s*\}/,
    );
    expect(css).toMatch(/\.semantic-card\[data-conflict='true'\]\s*\{[^}]*--ds-border-danger/);
    const card = /\.semantic-card\s*\{([^}]*)\}/.exec(css)![1]!;
    expect(card).not.toMatch(/danger/);
    expect(css).not.toMatch(/\.finding-list[^{]*semantic/);
  });

  it('sends only identifiers after confirmation and renders unscored, labelled candidates', async () => {
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(completed()));
    const { panel, openLink } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    expect(
      await within(panel).findByText(/Development testing only: analyze synthetic test pages/),
    ).toBeTruthy();
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    await waitFor(() => expect(callsTo('analyzeDecisionClaims')).toHaveLength(1));
    expect(callsTo('getClaimAnalysisStatus')).toHaveLength(1);
    expect(callsTo('analyzeDecisionClaims')[0]![1]).toEqual({
      release: { kind: 'version', id: '42' },
      pageId: '123',
      expectedVersion: 3,
    });
    const card = await within(panel).findByRole('listitem', { name: /Claim candidate: Refunds/ });
    expect(within(card).getByText(/AI candidate/)).toBeTruthy();
    expect(within(card).getByText(/Needs review · unscored/)).toBeTruthy();
    expect(within(card).getByText(/“Refunds settle within 5 business days”/)).toBeTruthy();
    expect(within(card).getByText(/Possible conflict, needs review/)).toBeTruthy();
    expect(within(card).getByText(/possible conflict with an issue/)).toBeTruthy();
    expect(
      within(panel).getByText(/2 claims discarded: 2 quote not found in the source/),
    ).toBeTruthy();
    expect(within(panel).getByText(/Redacted before sending: 1 link, 1 email/)).toBeTruthy();
    await userEvent.click(within(card).getByRole('button', { name: 'PAY-11' }));
    expect(openLink).toHaveBeenCalledWith('/browse/PAY-11', 'PAY-11');
    await userEvent.click(within(panel).getByRole('button', { name: 'View page version 3' }));
    expect(openLink).toHaveBeenLastCalledWith(
      '/wiki/pages/viewpage.action?pageId=123',
      'ADR-7 Refund settlement',
    );
  });

  it('keeps review actions in this session only', async () => {
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(completed()));
    const { panel } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    const card = await within(panel).findByRole('listitem', { name: /Claim candidate: Refunds/ });
    const before = mockedInvoke.mock.calls.length;
    await userEvent.click(within(card).getByRole('button', { name: 'Mark reviewed' }));
    expect(within(card).getByText(/Marked reviewed \(this session only\)/)).toBeTruthy();
    await userEvent.click(within(card).getByRole('button', { name: 'Dismiss as incorrect' }));
    expect(
      within(panel).getByText(/Dismissed as incorrect: Refunds settle within 5 business days/),
    ).toBeTruthy();
    await userEvent.click(within(panel).getByRole('button', { name: 'Undo' }));
    expect(within(panel).getByRole('listitem', { name: /Claim candidate: Refunds/ })).toBeTruthy();
    expect(mockedInvoke.mock.calls.length).toBe(before);
  });

  it('shows corroboration from a deterministic drift rule without scoring it', async () => {
    const advisory = {
      id: 'c1',
      subject: 'Refund settlement',
      predicate: 'is decided as',
      object: 'batch settlement',
      constraint: null,
      kind: 'decision',
      sourceLocation: 'h:2',
      evidenceExcerpt: 'Decision',
      confidence: 0.9,
      relations: [],
    };
    mockedInvoke
      .mockResolvedValueOnce(configuredStatus)
      .mockResolvedValueOnce(ok(completed([advisory])));
    const { panel } = renderPanel({
      driftEvaluations: [
        { ruleId: 'decision-superseded', targetId: '123', outcome: 'match', finding: {} as never },
      ],
    });
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    const card = await within(panel).findByRole('listitem', {
      name: /Claim candidate: Refund settlement/,
    });
    expect(within(card).getByText(/Corroborated · unscored/)).toBeTruthy();
    expect(within(card).getByText(/a deterministic drift rule matched this page/)).toBeTruthy();
  });

  it.each([
    [
      {
        state: 'rejected-output',
        pageId: '123',
        pageVersion: 3,
        pageTitle: 'ADR-7',
        pageUrl: '/wiki/x',
        analyzedAt: collectedAt,
        promptVersion: 'claims-prompt.v2',
        modelLabel: 'Fake test model',
        input: input().disclosure,
        reason: 'not-json',
      },
      /All output was discarded because the response was not valid JSON/,
    ],
    [
      { state: 'not-evaluated', pageId: '123', reason: 'model-timeout' },
      /The model did not answer in time/,
    ],
    [
      {
        state: 'not-evaluated',
        pageId: '123',
        reason: 'page-unavailable',
        detail: 'access-denied',
      },
      /read again as you; nothing was sent\. \(access-denied\)/,
    ],
    [
      { state: 'stale-collection', pageId: '123', expectedVersion: 3, currentVersion: 4 },
      /page changed since collection \(collected version 3,\s+now version 4\)/,
    ],
  ])('renders the %# outcome without candidates', async (result, message) => {
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(result));
    const { panel } = renderPanel();
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    expect(await within(panel).findByText(message)).toBeTruthy();
    expect(within(panel).queryByRole('listitem', { name: /Claim candidate/ })).toBeNull();
  });

  it('analyzes pages one at a time and stops on cancel or when the backend reports not-configured', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    mockedInvoke
      .mockResolvedValueOnce(configuredStatus)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const { panel } = renderPanel({
      confluence: confluenceResult([collected('123', 'Page A'), collected('124', 'Page B', 5)]),
    });
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 2 pages for analysis' }),
    );
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Cancel remaining pages' }),
    );
    resolveFirst(ok({ state: 'not-evaluated', pageId: '123', reason: 'model-unavailable' }));
    expect(await within(panel).findByText('Not analyzed: cancelled.')).toBeTruthy();
    expect(callsTo('analyzeDecisionClaims')).toHaveLength(1);

    cleanup();
    mockedInvoke.mockReset();
    mockedInvoke
      .mockResolvedValueOnce(configuredStatus)
      .mockResolvedValueOnce(ok({ state: 'not-configured' }));
    const second = renderPanel({
      confluence: confluenceResult([collected('123', 'Page A'), collected('124', 'Page B', 5)]),
    }).panel;
    await userEvent.click(within(second).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(second).findByRole('button', { name: 'Send 2 pages for analysis' }),
    );
    expect(
      await within(second).findByText(/Not analyzed: semantic analysis is not configured\.$/),
    ).toBeTruthy();
    expect(callsTo('analyzeDecisionClaims')).toHaveLength(1);
  });
});

describe('semantic results invalidation on evidence change', () => {
  const recollectedAt = '2026-12-12T11:30:00.000Z';
  type Props = {
    release?: { kind: 'version' | 'epic'; id: string };
    resetKey?: string;
    confluence?: ReleaseConfluenceResult;
  };
  function mount(initial: Props = {}) {
    const element = (props: Props) => (
      <SemanticClaimCandidates
        release={props.release ?? release}
        resetKey={props.resetKey ?? 'reset-1'}
        confluence={'confluence' in props ? props.confluence : confluenceResult()}
        driftEvaluations={[]}
        openLink={vi.fn()}
      />
    );
    const view = render(element(initial));
    return {
      panel: () => screen.getByRole('region', { name: 'Semantic claim candidates' }),
      update: (props: Props) => view.rerender(element(props)),
      unmount: view.unmount,
    };
  }
  async function analyzeOnce(panel: HTMLElement) {
    mockedInvoke.mockResolvedValueOnce(configuredStatus).mockResolvedValueOnce(ok(completed()));
    await userEvent.click(within(panel).getByRole('button', { name: 'Analyze decision claims' }));
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Send 1 page for analysis' }),
    );
    return within(panel).findByRole('listitem', { name: /Claim candidate: Refunds/ });
  }
  const candidates = (panel: HTMLElement) =>
    within(panel).queryAllByRole('listitem', { name: /Claim candidate/ });
  const clearedNotice =
    /Earlier results were cleared because the collected page or issue evidence changed/;

  it('derives a stable key from collection time, page set, page state and page version', () => {
    expect(recollectedAt).not.toBe(collectedAt);
    const base = claimEvidenceKey(confluenceResult());
    expect(claimEvidenceKey(undefined)).toBe('none');
    expect(claimEvidenceKey(confluenceResult())).toBe(base);
    expect(claimEvidenceKey(confluenceResult(undefined, recollectedAt))).not.toBe(base);
    expect(
      claimEvidenceKey(confluenceResult([collected('123', 'ADR-7 Refund settlement', 4)])),
    ).not.toBe(base);
    expect(
      claimEvidenceKey(
        confluenceResult([collected('123', 'ADR-7 Refund settlement'), collected('124', 'ADR-8')]),
      ),
    ).not.toBe(base);
    const unavailable = confluenceResult();
    if (unavailable.state !== 'completed') throw new Error('fixture');
    unavailable.pageStates[0] = {
      state: 'unavailable',
      pageId: '123',
      url: '/wiki/pages/viewpage.action?pageId=123',
      referencedBy: [],
      reason: 'not-current',
      attemptedAt: recollectedAt,
    };
    expect(claimEvidenceKey(unavailable)).not.toBe(base);
    // Page order alone is not an evidence change.
    const two = [collected('123', 'A'), collected('124', 'B')];
    expect(claimEvidenceKey(confluenceResult(two))).toBe(
      claimEvidenceKey(confluenceResult([...two].reverse())),
    );
    expect(claimEvidenceKey({ state: 'site-unavailable', attemptedAt: collectedAt })).not.toBe(
      claimEvidenceKey({ state: 'site-unavailable', attemptedAt: recollectedAt }),
    );
  });

  it('keeps results when the same evidence is passed again', async () => {
    const view = mount();
    await analyzeOnce(view.panel());
    view.update({ confluence: confluenceResult() });
    expect(candidates(view.panel())).toHaveLength(1);
    expect(within(view.panel()).queryByText(clearedNotice)).toBeNull();
  });

  it('clears results and review marks on release change, without a notice or a call', async () => {
    const view = mount();
    const card = await analyzeOnce(view.panel());
    await userEvent.click(within(card).getByRole('button', { name: 'Mark reviewed' }));
    const calls = mockedInvoke.mock.calls.length;
    view.update({ release: { kind: 'version', id: '43' } });
    expect(candidates(view.panel())).toHaveLength(0);
    expect(within(view.panel()).queryByText(/Marked reviewed/)).toBeNull();
    expect(within(view.panel()).queryByText(clearedNotice)).toBeNull();
    view.update({});
    expect(candidates(view.panel())).toHaveLength(0);
    expect(mockedInvoke.mock.calls.length).toBe(calls);
  });

  it('clears results as soon as a Confluence refresh starts and keeps them cleared after it', async () => {
    const view = mount();
    const card = await analyzeOnce(view.panel());
    await userEvent.click(within(card).getByRole('button', { name: 'Dismiss as incorrect' }));
    const calls = mockedInvoke.mock.calls.length;
    view.update({ confluence: undefined });
    expect(candidates(view.panel())).toHaveLength(0);
    expect(within(view.panel()).queryByText(/Dismissed as incorrect/)).toBeNull();
    expect(within(view.panel()).getByText(clearedNotice)).toBeTruthy();
    view.update({ confluence: confluenceResult(undefined, recollectedAt) });
    expect(candidates(view.panel())).toHaveLength(0);
    expect(within(view.panel()).getByText(clearedNotice)).toBeTruthy();
    expect(
      within(view.panel()).getByRole('button', { name: 'Analyze decision claims' }),
    ).toHaveProperty('disabled', false);
    expect(mockedInvoke.mock.calls.length).toBe(calls);
  });

  it('clears results when a collected page version or the page set changes', async () => {
    const view = mount();
    await analyzeOnce(view.panel());
    view.update({ confluence: confluenceResult([collected('123', 'ADR-7 Refund settlement', 4)]) });
    expect(candidates(view.panel())).toHaveLength(0);
    expect(within(view.panel()).getByText(clearedNotice)).toBeTruthy();

    cleanup();
    mockedInvoke.mockReset();
    const second = mount();
    await analyzeOnce(second.panel());
    second.update({
      confluence: confluenceResult([
        collected('123', 'ADR-7 Refund settlement'),
        collected('124', 'ADR-8 Retries'),
      ]),
    });
    expect(candidates(second.panel())).toHaveLength(0);
    expect(callsTo('analyzeDecisionClaims')).toHaveLength(1);
  });

  it('clears results when the Jira evidence is re-collected', async () => {
    const view = mount();
    await analyzeOnce(view.panel());
    view.update({ resetKey: 'reset-2' });
    expect(candidates(view.panel())).toHaveLength(0);
    expect(within(view.panel()).getByText(clearedNotice)).toBeTruthy();
  });

  it('discards an in-flight response and sends no further page after the evidence changes', async () => {
    let resolveFirst: (value: unknown) => void = () => undefined;
    mockedInvoke
      .mockResolvedValueOnce(configuredStatus)
      .mockImplementationOnce(() => new Promise((resolve) => (resolveFirst = resolve)));
    const pages = [collected('123', 'Page A'), collected('124', 'Page B', 5)];
    const view = mount({ confluence: confluenceResult(pages) });
    await userEvent.click(
      within(view.panel()).getByRole('button', { name: 'Analyze decision claims' }),
    );
    await userEvent.click(
      await within(view.panel()).findByRole('button', { name: 'Send 2 pages for analysis' }),
    );
    await waitFor(() => expect(callsTo('analyzeDecisionClaims')).toHaveLength(1));
    view.update({ confluence: confluenceResult(pages, recollectedAt) });
    resolveFirst(ok(completed()));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(callsTo('analyzeDecisionClaims')).toHaveLength(1);
    expect(candidates(view.panel())).toHaveLength(0);
    expect(
      within(view.panel()).queryByRole('button', { name: 'Cancel remaining pages' }),
    ).toBeNull();
    expect(within(view.panel()).getByText(clearedNotice)).toBeTruthy();
  });

  it('starts empty after a reload and analyzes normally again after invalidation', async () => {
    const view = mount();
    const card = await analyzeOnce(view.panel());
    await userEvent.click(within(card).getByRole('button', { name: 'Mark reviewed' }));
    view.unmount();
    mockedInvoke.mockReset();
    const reloaded = mount();
    expect(candidates(reloaded.panel())).toHaveLength(0);
    expect(within(reloaded.panel()).queryByText(clearedNotice)).toBeNull();
    expect(mockedInvoke).not.toHaveBeenCalled();

    reloaded.update({ confluence: confluenceResult(undefined, recollectedAt) });
    const again = await analyzeOnce(reloaded.panel());
    expect(within(again).queryByText(/Marked reviewed/)).toBeNull();
    expect(within(reloaded.panel()).queryByText(clearedNotice)).toBeNull();
    expect(callsTo('getClaimAnalysisStatus')).toHaveLength(1);
    expect(callsTo('analyzeDecisionClaims')).toHaveLength(1);
  });
});
