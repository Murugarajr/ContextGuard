// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import App from '../../src/frontend/App';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import { criteria } from '../fixtures/criteria';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  router: { open: vi.fn().mockResolvedValue(undefined) },
  view: { getContext: vi.fn().mockResolvedValue({ siteUrl: 'https://example.atlassian.net' }) },
}));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);

const at = '2026-12-13T12:00:00.000Z';
const ok = (data: unknown) => ({ ok: true, data });
const failed = { ok: false, error: { code: 'UPSTREAM_ERROR', message: 'Source unavailable' } };
const confluenceResult = {
  state: 'completed',
  collectedAt: at,
  totalReferences: 0,
  fetchedCount: 0,
  cappedCount: 0,
  pageStates: [],
  jiraHasMore: false,
  jiraDescriptionsPartial: false,
};
const dependencyResult = {
  state: 'completed',
  collectedAt: at,
  totalTargetsDiscovered: 1,
  fetchedRequests: 1,
  cappedCount: 0,
  jiraHasMore: false,
  dependencyStates: [
    {
      state: 'collected',
      targetIssueId: '901',
      targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
      targetKey: 'PLAT-9',
      summary: 'Fraud check',
      title: 'PLAT-9: Fraud check',
      webUrl: 'https://example.atlassian.net/browse/PLAT-9',
      relationshipBasis: 'BLOCKED_BY',
      statusName: 'To Do',
      statusCategoryKey: 'new',
      readiness: 'not-ready',
      readinessReason: 'missing',
      referencedBy: [
        { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
      ],
      collectedAt: at,
    },
  ],
};

/** Every read gets a later collection time, as in Jira. */
function issuePage(read: number, options: { blocked?: boolean; hasMore?: boolean; id?: string }) {
  const time = `2026-12-13T12:00:0${read}.000Z`;
  const id = options.id ?? '101';
  return {
    ...blockerContext,
    issues: [
      {
        ...blockerIssue,
        id,
        labels: {
          state: 'available' as const,
          value: options.blocked ? ['release-blocker'] : [],
        },
        jiraContext: normalizeJiraContext(
          {
            description: criteria('Refunds are checked before the money is sent.'),
            issuelinks: [],
          },
          'PAY-1',
          time,
        ),
        collectedAt: time,
      },
    ],
    ...(options.hasMore ? { nextPageToken: `after-${read}` } : {}),
    coverage: {
      ...blockerContext.coverage,
      hasMore: options.hasMore ?? false,
      firstCollectedAt: time,
      lastCollectedAt: time,
    },
  };
}

type Answers = Partial<Record<'issues' | 'confluence' | 'dependencies', (read: number) => unknown>>;
function backend(answers: Answers = {}) {
  let reads = 0;
  vi.mocked(invoke).mockImplementation(async (name) => {
    switch (name) {
      case 'listReleases':
        return ok({ releases: [blockerContext.release] });
      case 'getReleaseIssues':
        reads += 1;
        return answers.issues?.(reads) ?? ok(issuePage(reads, { blocked: true }));
      case 'getReleaseConfluencePages':
        return answers.confluence?.(reads) ?? ok(confluenceResult);
      case 'getReleaseDependencies':
        return answers.dependencies?.(reads) ?? ok(dependencyResult);
      case 'getClaimAnalysisStatus':
        return ok({ state: 'not-configured' });
      default:
        return ok({ items: [] });
    }
  });
}
const calls = (name: string) => vi.mocked(invoke).mock.calls.filter(([call]) => call === name);
async function openRelease() {
  render(<App />);
  await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
  await screen.findByRole('region', { name: 'Release confidence' });
}
const runButton = () => screen.getByRole('button', { name: 'Run full check' });
const score = (value: number) =>
  screen.findByRole('heading', { name: `Release confidence: ${value} / 100` });

describe('Run full check', () => {
  it('collects nothing until asked, then reads Jira again and both other sources once', async () => {
    backend();
    await openRelease();
    expect(screen.getByText(/Only Jira issues are checked so far/)).toBeTruthy();
    expect(calls('getReleaseConfluencePages')).toHaveLength(0);
    expect(calls('getReleaseDependencies')).toHaveLength(0);
    expect(await score(75)).toBeTruthy();

    await userEvent.click(runButton());
    expect(await screen.findByText('Full check finished.')).toBeTruthy();
    expect(await score(55)).toBeTruthy();
    expect(screen.queryByText(/Only Jira issues are checked so far/)).toBeNull();
    expect(calls('getReleaseIssues')).toHaveLength(2);
    expect(calls('getReleaseConfluencePages')).toHaveLength(1);
    expect(calls('getReleaseDependencies')).toHaveLength(1);
  });

  it('shows a higher score when the blocker is gone and the check runs again', async () => {
    backend({ issues: (read) => ok(issuePage(read, { blocked: read < 3 })) });
    await openRelease();
    await userEvent.click(runButton());
    expect(await score(55)).toBeTruthy();

    await userEvent.click(runButton());
    expect(await score(80)).toBeTruthy();
    expect(calls('getReleaseConfluencePages')).toHaveLength(2);
    expect(calls('getReleaseDependencies')).toHaveLength(2);
  });

  it('cannot be started twice, and locks the other read buttons while it runs', async () => {
    let finish!: (value: unknown) => void;
    backend({ dependencies: () => new Promise((resolve) => (finish = resolve)) });
    await openRelease();
    await userEvent.click(runButton());

    expect(await screen.findByText(/Checking linked Confluence pages/)).toBeTruthy();
    const disabled = (name: string) =>
      (screen.getByRole('button', { name }) as HTMLButtonElement).disabled;
    expect(disabled('Running full check…')).toBe(true);
    expect(disabled('Refresh issues')).toBe(true);
    expect(disabled('Refresh referenced Confluence pages')).toBe(true);

    await act(async () => finish(ok(dependencyResult)));
    expect(await screen.findByText('Full check finished.')).toBeTruthy();
    expect(calls('getReleaseDependencies')).toHaveLength(1);
  });

  it('names a source that failed, keeps the other result and does not retry by itself', async () => {
    backend({ confluence: () => failed });
    await openRelease();
    await userEvent.click(runButton());

    expect(
      await screen.findByText(/Full check finished, but Confluence could not be fully checked/),
    ).toBeTruthy();
    expect(await score(55)).toBeTruthy();
    expect(calls('getReleaseConfluencePages')).toHaveLength(1);
  });

  it('stops when Jira cannot be read, without asking the other sources', async () => {
    backend({ issues: (read) => (read === 1 ? undefined : failed) });
    await openRelease();
    await userEvent.click(runButton());

    expect(await screen.findByText(/Source unavailable/)).toBeTruthy();
    expect((runButton() as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/Full check finished/)).toBeNull();
    expect(calls('getReleaseConfluencePages')).toHaveLength(0);
  });

  it('reads two issue pages, like the Rovo action, and says when more remain', async () => {
    backend({
      issues: (read) => ok(issuePage(read, { blocked: true, hasMore: true, id: `10${read}` })),
    });
    await openRelease();
    await userEvent.click(runButton());

    expect(
      await screen.findByText(/but Jira release issues could not be fully checked/),
    ).toBeTruthy();
    // One read on opening, then two pages for the check.
    expect(calls('getReleaseIssues')).toHaveLength(3);
    expect(screen.getByText(/2 visible issues loaded · 2 pages retrieved/)).toBeTruthy();
  });

  it('continues with the issues it has when the second page fails', async () => {
    backend({
      issues: (read) =>
        read === 3 ? failed : ok(issuePage(read, { blocked: true, hasMore: true })),
    });
    await openRelease();
    await userEvent.click(runButton());
    expect(await screen.findByText(/Full check finished, but/)).toBeTruthy();
    expect(calls('getReleaseIssues')).toHaveLength(3);
    expect(calls('getReleaseDependencies')).toHaveLength(1);
  });

  it('clears its finished message when the issues are refreshed', async () => {
    backend();
    await openRelease();
    await userEvent.click(runButton());
    await screen.findByText('Full check finished.');

    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(await score(75)).toBeTruthy();
    expect(screen.queryByText('Full check finished.')).toBeNull();
    expect(calls('getReleaseConfluencePages')).toHaveLength(1);
  });
});

describe('repeated acceptance criteria findings', () => {
  it('shows one card and one deduction, with every issue still listed', async () => {
    const issues = [1, 2, 3].map((number) => ({
      ...blockerIssue,
      id: `20${number}`,
      key: `OPS-${number}`,
      labels: { state: 'available' as const, value: [] },
      url: `/browse/OPS-${number}`,
      evidence: {
        ...blockerIssue.evidence,
        objectKey: `OPS-${number}`,
        url: `/browse/OPS-${number}`,
      },
      jiraContext: normalizeJiraContext(
        { description: null, issuelinks: [] },
        `OPS-${number}`,
        blockerIssue.collectedAt,
      ),
    }));
    backend({ issues: () => ok({ ...blockerContext, issues }) });
    await openRelease();

    const title = '3 issues have no acceptance criteria in their descriptions';
    expect(await score(85)).toBeTruthy();
    const deductions = within(screen.getByLabelText('Itemised deductions'));
    expect(deductions.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      `${title} (medium)−15`,
    ]);
    const section = within(screen.getByRole('region', { name: 'Acceptance criteria check' }));
    expect(section.getByRole('heading', { name: title })).toBeTruthy();
    expect(section.getByText('−15 pts')).toBeTruthy();
    expect(section.getAllByText(/View evidence for OPS-\d/)).toHaveLength(3);
  });
});
