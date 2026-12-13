// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import App from '../../src/frontend/App';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { ReleaseDependencyResult } from '../../src/shared/types/dependency';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  router: { open: vi.fn().mockResolvedValue(undefined) },
  view: {
    getContext: vi.fn().mockResolvedValue({ siteUrl: 'https://contextguard-dev.atlassian.net' }),
  },
}));

beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);

const collectedAt = '2026-12-07T12:00:00.000Z';

const cleanJiraPage = {
  ...blockerContext,
  issues: [
    {
      ...blockerIssue,
      labels: { state: 'available' as const, value: [] },
      resolution: { state: 'available' as const, value: null },
      jiraContext: normalizeJiraContext(
        {
          issuelinks: [
            {
              id: '501',
              type: {
                id: '10000',
                name: 'Blocks',
                inward: 'is blocked by',
                outward: 'blocks',
              },
              inwardIssue: { id: '901', key: 'PLAT-9' },
            },
          ],
          description: {
            type: 'doc',
            version: 1,
            content: [
              {
                type: 'heading',
                attrs: { level: 2 },
                content: [{ type: 'text', text: 'Acceptance criteria' }],
              },
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: 'Verify cross-release dependency completion before launch.',
                  },
                ],
              },
            ],
          },
        },
        'PAY-1',
        collectedAt,
      ),
    },
  ],
};

describe('Jira and bounded Teamwork Graph dependency readiness integration', () => {
  it('evaluates dependencies only when requested, applies -20 deduction on not-ready target, and resets on Jira refresh', async () => {
    const depResult: ReleaseDependencyResult = {
      state: 'completed',
      collectedAt,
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
          summary: 'Provision billing webhook',
          title: 'PLAT-9: Provision billing webhook',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/PLAT-9',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
        },
      ],
    };

    let issueCalls = 0;
    vi.mocked(invoke).mockImplementation(async (name) => {
      if (name === 'listReleases') return { ok: true, data: { releases: [cleanJiraPage.release] } };
      if (name === 'getReleaseIssues') {
        issueCalls += 1;
        return {
          ok: true,
          data:
            issueCalls === 1
              ? cleanJiraPage
              : {
                  ...cleanJiraPage,
                  coverage: {
                    ...cleanJiraPage.coverage,
                    firstCollectedAt: '2026-12-08T12:00:00.000Z',
                    lastCollectedAt: '2026-12-08T12:00:00.000Z',
                  },
                },
        };
      }
      if (name === 'getReleaseDependencies') return { ok: true, data: depResult };
      return { ok: true, data: { items: [] } };
    });

    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');

    const section = await screen.findByRole('region', { name: 'Dependency readiness check' });
    expect(within(section).getByText(/have not been collected for this release yet/)).toBeTruthy();

    await userEvent.click(
      within(section).getByRole('button', { name: 'Collect dependency readiness' }),
    );

    expect(
      await within(section).findByRole('heading', {
        name: 'Dependency not ready: PLAT-9: Provision billing webhook',
      }),
    ).toBeTruthy();

    const confidence = screen.getByRole('region', { name: 'Release confidence' });
    expect(within(confidence).getByText('Release confidence: 80 / 100')).toBeTruthy();
    expect(within(confidence).getByText(/Dependency not ready: PLAT-9/)).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    const refreshedSection = await screen.findByRole('region', {
      name: 'Dependency readiness check',
    });
    expect(
      within(refreshedSection).getByRole('button', { name: 'Collect dependency readiness' }),
    ).toBeTruthy();
  });

  it('ignores stale Teamwork Graph responses after Jira refresh replaces the issue snapshot', async () => {
    let resolveDeps!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveDeps = resolve;
    });
    let refreshed = false;

    vi.mocked(invoke).mockImplementation(async (name) => {
      if (name === 'listReleases') return { ok: true, data: { releases: [cleanJiraPage.release] } };
      if (name === 'getReleaseDependencies') return pending;
      return {
        ok: true,
        data: refreshed
          ? {
              ...cleanJiraPage,
              coverage: {
                ...cleanJiraPage.coverage,
                firstCollectedAt: '2026-12-08T12:00:00.000Z',
                lastCollectedAt: '2026-12-08T12:00:00.000Z',
              },
            }
          : cleanJiraPage,
      };
    });

    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    const section = await screen.findByRole('region', { name: 'Dependency readiness check' });
    await userEvent.click(
      within(section).getByRole('button', { name: 'Collect dependency readiness' }),
    );
    expect(within(section).getByRole('status')).toBeTruthy();

    refreshed = true;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));

    await act(async () => {
      resolveDeps({
        ok: true,
        data: {
          state: 'completed',
          collectedAt,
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
              summary: 'Stale response',
              title: 'PLAT-9: Stale response',
              webUrl: '/browse/PLAT-9',
              relationshipBasis: 'BLOCKED_BY',
              statusName: 'To Do',
              statusCategoryKey: 'new',
              readiness: 'not-ready',
              readinessReason: 'missing',
              referencedBy: [],
              collectedAt,
            },
          ],
        },
      });
    });

    expect(screen.queryByRole('heading', { name: /Dependency not ready: PLAT-9/ })).toBeNull();
  });

  it.each([
    ['To Do', 'not-ready', 80, 'Dependency not ready: PLAT-9: Fraud check'],
    ['Done', 'ready', 100, /detected in the dependencies checked/],
  ] as const)(
    'says so when Jira supplied a %s status because Teamwork Graph failed',
    async (statusName, readiness, score, shown) => {
      const result: ReleaseDependencyResult = {
        state: 'completed',
        collectedAt,
        totalTargetsDiscovered: 1,
        fetchedRequests: 2,
        cappedCount: 0,
        jiraHasMore: false,
        sourceFailures: [
          {
            issueId: '101',
            issueKey: 'PAY-1',
            issueUrl: '/browse/PAY-1',
            state: 'failed',
            reason: 'graphql-error',
            attemptedAt: collectedAt,
          },
        ],
        fatalFailure: { state: 'failed', reason: 'graphql-error' },
        dependencyStates: [
          {
            state: 'collected',
            readFrom: 'jira-issue-link',
            targetIssueId: '901',
            targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
            targetKey: 'PLAT-9',
            summary: 'Fraud check',
            title: 'PLAT-9: Fraud check',
            webUrl: '/browse/PLAT-9',
            relationshipBasis: 'BLOCKED_BY',
            statusName,
            readiness,
            readinessReason: 'missing',
            referencedBy: [
              { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
            ],
            collectedAt,
          },
        ],
      };
      vi.mocked(invoke).mockImplementation(async (name) => {
        if (name === 'listReleases')
          return { ok: true, data: { releases: [cleanJiraPage.release] } };
        if (name === 'getReleaseIssues') return { ok: true, data: cleanJiraPage };
        if (name === 'getReleaseDependencies') return { ok: true, data: result };
        return { ok: true, data: { items: [] } };
      });

      render(<App />);
      await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
      const section = await screen.findByRole('region', { name: 'Dependency readiness check' });
      await userEvent.click(
        within(section).getByRole('button', { name: 'Collect dependency readiness' }),
      );

      expect(
        await within(section).findByText(
          'Teamwork Graph could not answer, so 1 dependency uses the status from Jira issue links instead.',
        ),
      ).toBeTruthy();
      expect(within(section).getByText(shown)).toBeTruthy();
      const confidence = screen.getByRole('region', { name: 'Release confidence' });
      expect(within(confidence).getByText(`Release confidence: ${score} / 100`)).toBeTruthy();
      expect(
        within(confidence).getByText(/1 dependency was read from Jira issue links instead/),
      ).toBeTruthy();
    },
  );

  it('surfaces Teamwork Graph invocation errors without fabricating readiness deductions', async () => {
    vi.mocked(invoke).mockImplementation(async (name) => {
      if (name === 'listReleases') return { ok: true, data: { releases: [cleanJiraPage.release] } };
      if (name === 'getReleaseIssues') return { ok: true, data: cleanJiraPage };
      if (name === 'getReleaseDependencies') {
        return { ok: false, error: { code: 'UPSTREAM_ERROR', message: 'Graph unavailable' } };
      }
      return { ok: true, data: { items: [] } };
    });

    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    const section = await screen.findByRole('region', { name: 'Dependency readiness check' });
    await userEvent.click(
      within(section).getByRole('button', { name: 'Collect dependency readiness' }),
    );

    expect(await within(section).findByText(/Graph unavailable/)).toBeTruthy();
    const confidence = screen.getByRole('region', { name: 'Release confidence' });
    expect(within(confidence).getByText('Release confidence: 100 / 100')).toBeTruthy();
  });
});
