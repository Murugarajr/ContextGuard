// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke, router } from '@forge/bridge';
import App from '../../src/frontend/App';
import type { ReleaseIssuesPage } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import {
  document as adfDocument,
  pageUrl,
  referencesFor,
  textLink,
} from '../fixtures/descriptions';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  router: { open: vi.fn().mockResolvedValue(undefined) },
  view: {
    getContext: vi.fn().mockResolvedValue({ siteUrl: 'https://contextguard-dev.atlassian.net' }),
  },
}));

const release = { kind: 'version' as const, id: '42', title: 'Payments 4.2', status: 'Unreleased' };
const options = { ok: true, data: { releases: [release] } };
const issues = {
  ok: true,
  data: {
    release,
    issues: [
      {
        id: '101',
        key: 'PAY-1',
        summary: 'Verify receipt',
        status: 'Done',
        statusCategory: 'done',
        type: 'Task',
        assignee: null,
        updatedAt: '',
        url: '/browse/PAY-1',
        labels: { state: 'available', value: [] },
        resolution: { state: 'available', value: null },
        descriptionReferences: { state: 'unavailable', reason: 'missing' },
        evidence: { source: 'jira', type: 'jira-issue', objectKey: 'PAY-1', url: '/browse/PAY-1' },
        collectedAt: '2026-11-03T12:00:00Z',
      },
    ],
    collectedAt: '2026-11-03T12:00:00Z',
    coverage: {
      scope: 'visible-issues-in-selected-release',
      startedFromFirstPage: true,
      pagesRetrieved: 1,
      uniqueIssuesLoaded: 1,
      hasMore: false,
      firstCollectedAt: '2026-11-03T12:00:00Z',
      lastCollectedAt: '2026-11-03T12:00:00Z',
    },
  },
} satisfies { ok: true; data: ReleaseIssuesPage };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(invoke).mockReset();
});
afterEach(cleanup);

describe('project page', () => {
  it('replaces extended Jira evidence on refresh while preserving the blocker rule', async () => {
    const fields = {
      issuelinks: [
        {
          id: '30',
          type: {
            id: '10',
            name: 'Custom relationship',
            inward: 'receives from',
            outward: 'supplies to',
          },
          outwardIssue: { id: '200', key: 'OTHER-1' },
        },
      ],
      description: adfDocument({ type: 'text', text: 'Old Jira context evidence' }),
    };
    const first = {
      ...blockerContext,
      release,
      issues: [
        {
          ...blockerIssue,
          jiraContext: normalizeJiraContext(fields, 'PAY-1', blockerIssue.collectedAt),
        },
      ],
    };
    const laterTime = '2026-11-07T13:00:00.000Z';
    const next = {
      ...first,
      collectedAt: laterTime,
      issues: [
        {
          ...blockerIssue,
          collectedAt: laterTime,
          jiraContext: normalizeJiraContext({}, 'PAY-1', laterTime),
        },
      ],
      coverage: { ...first.coverage, firstCollectedAt: laterTime, lastCollectedAt: laterTime },
    };
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({ ok: true, data: first })
      .mockResolvedValueOnce({ ok: true, data: next });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    expect(await screen.findByText('Old Jira context evidence')).toBeTruthy();
    expect(screen.getByText('OTHER-1')).toBeTruthy();
    expect(screen.getByText('Unresolved release blocker: PAY-1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(await screen.findByText('Description unavailable (missing).')).toBeTruthy();
    expect(screen.queryByText('Old Jira context evidence')).toBeNull();
    expect(screen.queryByText('OTHER-1')).toBeNull();
    expect(screen.getByText('Unresolved release blocker: PAY-1')).toBeTruthy();
  });

  it('replaces description references on pagination and refresh, and clears them when selecting another release', async () => {
    const first = referencesFor(adfDocument(textLink(pageUrl('123')), textLink(pageUrl('456'))));
    const refreshed = referencesFor(adfDocument(textLink(pageUrl('789'))));
    const withDescription = (
      descriptionReferences: ReleaseIssuesPage['issues'][number]['descriptionReferences'],
    ) => ({
      ...blockerContext,
      issues: [{ ...blockerIssue, descriptionReferences }],
    });
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [blockerContext.release, release] } })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...withDescription(first),
          nextPageToken: 'next',
          coverage: { ...blockerContext.coverage, hasMore: true },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: withDescription({ state: 'unavailable', reason: 'missing' }),
      })
      .mockResolvedValueOnce({ ok: true, data: withDescription(refreshed) })
      .mockResolvedValueOnce(issues);
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await userEvent.click(await screen.findByText('Context details for PAY-1'));
    await userEvent.selectOptions(screen.getByLabelText('Select a reference for PAY-1'), '456');
    await userEvent.click(
      screen.getByRole('button', { name: 'Open referenced page 456 from PAY-1' }),
    );
    expect(router.open).toHaveBeenCalledWith('/wiki/pages/viewpage.action?pageId=456');
    await userEvent.click(screen.getByRole('button', { name: 'Load more issues' }));
    await screen.findByText(/Description unavailable: Jira did not return the field/);
    expect(screen.queryByRole('button', { name: /Open referenced page/ })).toBeNull();
    expect(screen.queryByLabelText('Select a reference for PAY-1')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeTruthy();
    expect(screen.getByText(/2 pages retrieved/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    await userEvent.click(await screen.findByText('Context details for PAY-1'));
    expect(
      await screen.findByRole('button', { name: 'Open referenced page 789 from PAY-1' }),
    ).toBeTruthy();
    expect(screen.queryByText('/wiki/pages/viewpage.action?pageId=456')).toBeNull();
    expect(screen.getByText(/1 page retrieved/)).toBeTruthy();
    await userEvent.selectOptions(screen.getByLabelText('Release'), 'version:42');
    await screen.findByText('Verify receipt');
    expect(screen.queryByText('/wiki/pages/viewpage.action?pageId=789')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
  });

  it('keeps reference timestamps unchanged and labels prior partial evidence when the next page fails', async () => {
    const descriptionReferences = referencesFor(adfDocument(textLink(pageUrl('123'))));
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          issues: [{ ...issues.data.issues[0], descriptionReferences }],
          nextPageToken: 'next',
          coverage: { ...issues.data.coverage, hasMore: true },
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'UPSTREAM_ERROR', message: 'Next page failed.' },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.click(await screen.findByText('Context details for PAY-1'));
    const previousTimes = [...document.querySelectorAll('time')].map((time) => time.dateTime);
    await userEvent.click(screen.getByRole('button', { name: 'Load more issues' }));
    await screen.findByRole('alert');
    expect(screen.getByText(/Showing previously collected partial evidence/)).toBeTruthy();
    expect([...document.querySelectorAll('time')].map((time) => time.dateTime)).toEqual(
      previousTimes,
    );
    expect(
      screen.getByRole('button', { name: 'Open referenced page 123 from PAY-1' }),
    ).toBeTruthy();
    expect(screen.getByText(/More visible results remain/)).toBeTruthy();
  });

  it('replaces a displayed finding with not-evaluated when a later page has unavailable evidence', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [blockerContext.release] } })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...blockerContext,
          nextPageToken: 'next',
          coverage: { ...blockerContext.coverage, hasMore: true },
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...blockerContext,
          issues: [{ ...blockerIssue, labels: { state: 'unavailable', reason: 'missing' } }],
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
    await userEvent.click(screen.getByRole('button', { name: 'Load more issues' }));
    expect(await screen.findByText('Blocker check not evaluated')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
    expect(
      screen.getByText('0 evaluated · 1 not evaluated · 1 retrieved visible issues'),
    ).toBeTruthy();
    expect(screen.queryByText('No matching blockers in evaluated issues')).toBeNull();
    await userEvent.click(screen.getByText('Context details for PAY-1'));
    expect(screen.getByText('Labels unavailable')).toBeTruthy();
  });

  it('removes a displayed finding when a full refresh returns unavailable resolution evidence', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [blockerContext.release] } })
      .mockResolvedValueOnce({ ok: true, data: blockerContext })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...blockerContext,
          issues: [{ ...blockerIssue, resolution: { state: 'unavailable', reason: 'malformed' } }],
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(await screen.findByText('Blocker check not evaluated')).toBeTruthy();
    expect(
      screen.getByText('0 evaluated · 1 not evaluated · 1 retrieved visible issues'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
    expect(screen.queryByText('No matching blockers in evaluated issues')).toBeNull();
  });

  it.each(['UPSTREAM_ERROR', 'RATE_LIMITED', 'bridge'])(
    'failed refresh (%s) displays neither prior evidence nor a new collection time, and recovers',
    async (code) => {
      let rejectRefresh!: (error: unknown) => void;
      const pending = new Promise((_, reject) => {
        rejectRefresh = reject;
      });
      const newTime = '2026-11-04T16:30:00.000Z';
      vi.mocked(invoke)
        .mockResolvedValueOnce({ ok: true, data: { releases: [blockerContext.release] } })
        .mockResolvedValueOnce({ ok: true, data: blockerContext })
        .mockImplementationOnce(() =>
          code === 'bridge'
            ? (pending as ReturnType<typeof invoke>)
            : (pending.catch(() => ({
                ok: false,
                error: { code, message: 'Refresh failed.' },
              })) as ReturnType<typeof invoke>),
        )
        .mockResolvedValueOnce({
          ok: true,
          data: {
            ...blockerContext,
            collectedAt: newTime,
            coverage: {
              ...blockerContext.coverage,
              firstCollectedAt: newTime,
              lastCollectedAt: newTime,
            },
            issues: [{ ...blockerIssue, collectedAt: newTime }],
          },
        });
      render(<App />);
      await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
      await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
      await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
      expect(screen.queryByRole('table')).toBeNull();
      expect(document.querySelectorAll('time')).toHaveLength(0);
      await act(async () => rejectRefresh(new Error('network failure')));
      await screen.findByRole('alert');
      expect(screen.queryByRole('region', { name: 'Release blocker check' })).toBeNull();
      expect(document.querySelectorAll('time')).toHaveLength(0);
      expect(screen.queryByText('No matching blockers in evaluated issues')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
      expect(
        [...document.querySelectorAll('time')].every((time) => time.dateTime === newTime),
      ).toBe(true);
    },
  );

  it('refresh hides old findings and updates from the new evidence; access failures never become clear results', async () => {
    let finishRefresh!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finishRefresh = resolve;
    });
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [blockerContext.release] } })
      .mockResolvedValueOnce({ ok: true, data: blockerContext })
      .mockImplementationOnce(() => pending as ReturnType<typeof invoke>)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'PERMISSION_DENIED', message: 'Access lost.' },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(screen.queryByRole('region', { name: 'Release blocker check' })).toBeNull();
    await act(async () =>
      finishRefresh({
        ok: true,
        data: {
          ...blockerContext,
          issues: [{ ...blockerIssue, labels: { state: 'available', value: [] } }],
        },
      }),
    );
    expect(await screen.findByText('No matching blockers in evaluated issues')).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Access lost.');
    expect(screen.queryByRole('region', { name: 'Release blocker check' })).toBeNull();
    expect(screen.queryByText('No matching blockers in evaluated issues')).toBeNull();
  });

  it('keeps findings on page failure, replaces duplicates on success and rejects late findings after selection changes', async () => {
    let finishPage!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finishPage = resolve;
    });
    const firstPage = {
      ...blockerContext,
      nextPageToken: 'next',
      coverage: { ...blockerContext.coverage, hasMore: true },
    };
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [blockerContext.release, release] } })
      .mockResolvedValueOnce({ ok: true, data: firstPage })
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'UPSTREAM_ERROR', message: 'Next page failed.' },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          ...firstPage,
          issues: [
            {
              ...blockerIssue,
              resolution: { state: 'available', value: { id: '1', name: 'Fixed' } },
            },
          ],
        },
      })
      .mockImplementationOnce(() => pending as ReturnType<typeof invoke>)
      .mockResolvedValueOnce(issues);
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await userEvent.click(await screen.findByRole('button', { name: 'Load more issues' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Next page failed.');
    expect(screen.getByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeTruthy();
    expect(screen.getByText(/More pages remain; results are partial/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Load more issues' }));
    expect(await screen.findByText('No matching blockers in evaluated issues')).toBeTruthy();
    expect(
      screen.getByText('1 evaluated · 0 not evaluated · 1 retrieved visible issues'),
    ).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Load more issues' }));
    await userEvent.selectOptions(screen.getByLabelText('Release'), 'version:42');
    await screen.findByText('Verify receipt');
    await act(async () => finishPage({ ok: true, data: blockerContext }));
    expect(screen.queryByRole('heading', { name: 'Unresolved release blocker: PAY-1' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Payments 4.2' })).toBeTruthy();
  });

  it('does not present an empty retrieved page as an empty release when more pages remain', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          issues: [],
          nextPageToken: 'next',
          coverage: { ...issues.data.coverage, uniqueIssuesLoaded: 0, hasMore: true },
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    expect(await screen.findByText('No visible issues on retrieved pages')).toBeTruthy();
    expect(screen.queryByText('No visible issues in this release')).toBeNull();
    expect(screen.getByRole('button', { name: 'Load more issues' })).toBeTruthy();
  });

  it('renders known labels, resolution, collection time and a working Jira evidence link', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          issues: [
            {
              ...issues.data.issues[0],
              labels: { state: 'available', value: ['payments', 'release-blocker'] },
              resolution: { state: 'available', value: { id: '1', name: 'Fixed' } },
            },
          ],
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.click(await screen.findByText('Context details for PAY-1'));
    expect(screen.getByText('payments, release-blocker')).toBeTruthy();
    expect(screen.getByText('Fixed')).toBeTruthy();
    expect(screen.getByText(/1 page retrieved/)).toBeTruthy();
    expect(screen.getByText(/Jira reports no more visible results/)).toBeTruthy();
    expect(document.querySelector('time')?.dateTime).toBe('2026-11-03T12:00:00Z');
    expect(screen.queryByText(/confidence score|ready to release/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Open Jira evidence for PAY-1' }));
    expect(router.open).toHaveBeenCalledWith('/browse/PAY-1');
  });

  it('renders No labels and Unresolved only for explicitly known empty values', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(options).mockResolvedValueOnce(issues);
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.click(await screen.findByText('Context details for PAY-1'));
    expect(screen.getByText('No labels')).toBeTruthy();
    expect(screen.getByText('Unresolved')).toBeTruthy();
  });

  it.each(['missing', 'malformed'] as const)(
    'renders unavailable states for %s fields',
    async (reason) => {
      vi.mocked(invoke)
        .mockResolvedValueOnce(options)
        .mockResolvedValueOnce({
          ...issues,
          data: {
            ...issues.data,
            issues: [
              {
                ...issues.data.issues[0],
                labels: { state: 'unavailable', reason },
                resolution: { state: 'unavailable', reason },
                assignee: undefined,
              },
            ],
          },
        });
      render(<App />);
      await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
      await userEvent.click(await screen.findByText('Context details for PAY-1'));
      expect(screen.getByText('Labels unavailable')).toBeTruthy();
      expect(screen.getByText('Resolution unavailable')).toBeTruthy();
      expect(screen.getByText('Owner unavailable')).toBeTruthy();
      expect(screen.queryByText('No labels')).toBeNull();
      expect(screen.queryByText('Unresolved')).toBeNull();
      expect(screen.queryByText('Unassigned')).toBeNull();
    },
  );

  it('refreshes from page one and replaces the old context and collection window', async () => {
    let finishRefresh!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finishRefresh = resolve;
    });
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce(issues)
      .mockImplementationOnce(() => pending as ReturnType<typeof invoke>);
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await screen.findByText('Verify receipt');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(screen.queryByText('Verify receipt')).toBeNull();
    expect(screen.getByText('Loading release issues…')).toBeTruthy();
    const newTime = '2026-11-04T13:00:00Z';
    await act(async () =>
      finishRefresh({
        ...issues,
        data: {
          ...issues.data,
          collectedAt: newTime,
          coverage: {
            ...issues.data.coverage,
            firstCollectedAt: newTime,
            lastCollectedAt: newTime,
          },
          issues: [
            {
              ...issues.data.issues[0],
              summary: 'Fresh receipt',
              collectedAt: newTime,
              labels: { state: 'available', value: ['fresh'] },
            },
          ],
        },
      }),
    );
    expect(await screen.findByText('Fresh receipt')).toBeTruthy();
    expect(screen.getByText(/1 page retrieved/)).toBeTruthy();
    expect([...document.querySelectorAll('time')].every((time) => time.dateTime === newTime)).toBe(
      true,
    );
    expect(invoke).toHaveBeenLastCalledWith('getReleaseIssues', {
      release: { kind: 'version', id: '42' },
    });
  });

  it('keeps prior coverage partial when loading the next page fails', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          nextPageToken: 'next',
          coverage: { ...issues.data.coverage, hasMore: true },
        },
      })
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'UPSTREAM_ERROR', message: 'Next page failed.' },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.click(await screen.findByRole('button', { name: 'Load more issues' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Next page failed.');
    expect(screen.getByText('Verify receipt')).toBeTruthy();
    expect(screen.getByText(/1 page retrieved/)).toBeTruthy();
    expect(screen.getByText(/More visible results remain/)).toBeTruthy();
    expect(screen.queryByText(/Jira reports no more visible results/)).toBeNull();
    expect(screen.queryByText('No visible issues in this release')).toBeNull();
  });

  it('discards context and coverage from a late page after changing selection', async () => {
    let finishPage!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      finishPage = resolve;
    });
    const secondRelease = { ...release, id: '43', title: 'Payments 4.3' };
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [release, secondRelease] } })
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          nextPageToken: 'next',
          coverage: { ...issues.data.coverage, hasMore: true },
        },
      })
      .mockImplementationOnce(() => pending as ReturnType<typeof invoke>)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          release: secondRelease,
          issues: [],
          coverage: { ...issues.data.coverage, uniqueIssuesLoaded: 0 },
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.click(await screen.findByRole('button', { name: 'Load more issues' }));
    await userEvent.selectOptions(screen.getByLabelText('Release'), 'version:43');
    await screen.findByText('No visible issues in this release');
    await act(async () => finishPage(issues));
    expect(screen.queryByText('Verify receipt')).toBeNull();
    expect(screen.getByText(/0 visible issues loaded/)).toBeTruthy();
    expect(screen.getByText(/1 page retrieved/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Payments 4.3' })).toBeTruthy();
  });

  it('loads additional release pages without reloading completed source lists', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [release], versionStartAt: 50 } })
      .mockResolvedValueOnce({
        ok: true,
        data: { releases: [{ ...release, id: '43', title: 'Payments 4.3' }] },
      });
    render(<App />);
    await userEvent.click(await screen.findByRole('button', { name: 'Load more releases' }));
    expect(await screen.findByRole('option', { name: 'Payments 4.3 · Unreleased' })).toBeTruthy();
    expect(invoke).toHaveBeenLastCalledWith('listReleases', {
      versionStartAt: 50,
      epicNextPageToken: undefined,
      versionsDone: false,
      epicsDone: true,
    });
    expect(screen.queryByRole('button', { name: 'Load more releases' })).toBeNull();
  });

  it('appends issue pages while removing duplicate issues', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          nextPageToken: 'next',
          coverage: { ...issues.data.coverage, hasMore: true },
        },
      })
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          collectedAt: '2026-11-03T12:01:00Z',
          coverage: {
            ...issues.data.coverage,
            startedFromFirstPage: false,
            firstCollectedAt: '2026-11-03T12:01:00Z',
            lastCollectedAt: '2026-11-03T12:01:00Z',
            uniqueIssuesLoaded: 2,
          },
          issues: [
            {
              ...issues.data.issues[0],
              labels: { state: 'available', value: ['new-evidence'] },
              collectedAt: '2026-11-03T12:01:00Z',
            },
            { ...issues.data.issues[0], id: '102', key: 'PAY-2', summary: 'Confirm rollout' },
          ],
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    expect(await screen.findByText('More visible results remain.', { exact: false })).toBeTruthy();
    await userEvent.click(await screen.findByRole('button', { name: 'Load more issues' }));
    expect(await screen.findByText('Confirm rollout')).toBeTruthy();
    expect(screen.getAllByText('Verify receipt')).toHaveLength(1);
    expect(screen.getByText(/2 visible issues loaded/)).toBeTruthy();
    expect(screen.getByText(/2 pages retrieved/)).toBeTruthy();
    expect(screen.getByText(/Jira reports no more visible results/)).toBeTruthy();
    await userEvent.click(screen.getByText('Context details for PAY-1'));
    expect(screen.getByText('new-evidence')).toBeTruthy();
    const times = [...document.querySelectorAll('time')].map((time) => time.dateTime);
    expect(times).toContain('2026-11-03T12:00:00Z');
    expect(times).toContain('2026-11-03T12:01:00Z');
    expect(invoke).toHaveBeenLastCalledWith('getReleaseIssues', { release, nextPageToken: 'next' });
  });

  it('clears previous work when a refresh is denied', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce(issues)
      .mockResolvedValueOnce({
        ok: false,
        error: { code: 'PERMISSION_DENIED', message: 'Access revoked.' },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await screen.findByText('Verify receipt');
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(await screen.findByText('Access revoked.')).toBeTruthy();
    expect(screen.queryByText('Verify receipt')).toBeNull();
  });

  it('shows loading, a release selector, live issues, and a working Jira navigation action', async () => {
    vi.mocked(invoke).mockResolvedValueOnce(options).mockResolvedValueOnce(issues);
    render(<App />);
    expect(screen.getByRole('status').textContent).toContain('Loading releases');
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    expect(await screen.findByText('Verify receipt')).toBeTruthy();
    expect(screen.getByText('Unassigned')).toBeTruthy();
    expect(screen.getByText(/does not assess release readiness/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'PAY-1' }));
    expect(router.open).toHaveBeenCalledWith('/browse/PAY-1');
    expect(invoke).toHaveBeenCalledWith('getReleaseIssues', {
      release: { kind: 'version', id: '42' },
    });
  });

  it('shows a clear empty release list', async () => {
    vi.mocked(invoke).mockResolvedValue({ ok: true, data: { releases: [] } });
    render(<App />);
    expect(await screen.findByText('No releases found')).toBeTruthy();
  });

  it('distinguishes a permission-denied result', async () => {
    vi.mocked(invoke).mockResolvedValue({
      ok: false,
      error: { code: 'PERMISSION_DENIED', message: 'Browse Projects permission required.' },
    });
    render(<App />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('Access needed')).toBeTruthy();
  });

  it.each(['PERMISSION_DENIED', 'NOT_FOUND', 'RATE_LIMITED', 'UPSTREAM_ERROR'] as const)(
    'shows a %s release-discovery failure instead of an empty release list',
    async (code) => {
      vi.mocked(invoke).mockResolvedValue({
        ok: false,
        error: { code, message: 'Release discovery failed.' },
      });
      render(<App />);
      expect((await screen.findByRole('alert')).textContent).toContain('Release discovery failed.');
      expect(screen.queryByText('No releases found')).toBeNull();
      expect(screen.queryByLabelText('Release')).toBeNull();
    },
  );

  it.each(['PERMISSION_DENIED', 'NOT_FOUND', 'RATE_LIMITED', 'UPSTREAM_ERROR'] as const)(
    'shows a %s issue-fetch failure instead of an empty issue list',
    async (code) => {
      vi.mocked(invoke)
        .mockResolvedValueOnce(options)
        .mockResolvedValueOnce({
          ok: false,
          error: { code, message: 'Issue retrieval failed.' },
        });
      render(<App />);
      await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
      expect((await screen.findByRole('alert')).textContent).toContain('Issue retrieval failed.');
      expect(screen.queryByText('No releases found')).toBeNull();
      expect(screen.queryByText('No visible issues in this release')).toBeNull();
      expect(screen.queryByRole('table')).toBeNull();
    },
  );

  it('handles bridge failures and retries the release list', async () => {
    vi.mocked(invoke)
      .mockRejectedValueOnce(new Error('internal secret'))
      .mockResolvedValueOnce(options);
    render(<App />);
    expect(await screen.findByText('Unable to load release context')).toBeTruthy();
    expect(screen.queryByText('internal secret')).toBeNull();
    expect(screen.queryByText('No releases found')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Release')).toBeTruthy();
  });

  it('shows an empty issue list without claiming the release is safe', async () => {
    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          issues: [],
          coverage: { ...issues.data.coverage, uniqueIssuesLoaded: 0 },
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    expect(await screen.findByText('No visible issues in this release')).toBeTruthy();
  });

  it('discards a late response after the user switches releases', async () => {
    let resolveFirst!: (value: unknown) => void;
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const secondRelease = { ...release, id: '43', title: 'Payments 4.3' };
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: { releases: [release, secondRelease] } })
      .mockImplementationOnce(() => first as ReturnType<typeof invoke>)
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          release: secondRelease,
          issues: [],
          coverage: { ...issues.data.coverage, uniqueIssuesLoaded: 0 },
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.selectOptions(screen.getByLabelText('Release'), 'version:43');
    await screen.findByText('No visible issues in this release');
    resolveFirst(issues);
    await waitFor(() => expect(screen.queryByText('Verify receipt')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Payments 4.3' })).toBeTruthy();
  });

  it('keeps saved snapshot issues out of the live issue table, live blocker check and live counts', async () => {
    const savedAt = '2026-11-07T12:00:00.000Z';
    const expiresAt = '2027-02-05T12:00:00.000Z';
    const snapshotId = `${String(Date.parse(savedAt)).padStart(15, '0')}-${'a'.repeat(32)}`;
    // A saved-only issue that would produce a blocker finding if it ever reached the live check.
    const savedOnly = {
      id: '9',
      key: 'PAY-9',
      summary: 'Saved-only blocker',
      status: 'To Do',
      type: 'Task',
      labels: { state: 'available', value: ['release-blocker'] },
      resolution: { state: 'available', value: null },
      url: '/browse/PAY-9',
      collectedAt: savedAt,
    };
    vi.mocked(invoke).mockImplementation(async (name: string) => {
      switch (name) {
        case 'listReleases':
          return options;
        case 'getReleaseIssues':
          return issues;
        case 'listSnapshots':
          return {
            ok: true,
            data: {
              state: 'available',
              snapshots: [{ snapshotId, savedAt, expiresAt, issueCount: 1, hasMore: false }],
              unreadable: [],
              expiredCount: 0,
              moreStored: false,
            },
          };
        case 'getSnapshot':
          return {
            ok: true,
            data: {
              state: 'available',
              snapshot: {
                snapshotId,
                release,
                savedAt,
                expiresAt,
                coverage: {
                  pagesRetrieved: 1,
                  issuesSaved: 1,
                  hasMore: false,
                  firstCollectedAt: savedAt,
                  lastCollectedAt: savedAt,
                },
                issues: [savedOnly],
                hiddenCount: 0,
              },
            },
          };
        default:
          throw new Error(`Unexpected resolver ${name}`);
      }
    });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    const liveTable = await screen.findByRole('table', { name: 'Jira issues in Payments 4.2' });
    const before = {
      table: liveTable.textContent,
      blockers: screen.getByRole('region', { name: 'Release blocker check' }).textContent,
      counts: screen.getByText(/visible issues loaded/).textContent,
    };
    expect(before.table).toContain('PAY-1');

    await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    const details = await screen.findByRole('region', { name: 'Saved snapshot details' });
    // Precondition: the snapshot really is on screen and holds PAY-9 as a blocker.
    expect(details.textContent).toContain('PAY-9');
    expect(details.textContent).toContain('Unresolved release blocker: PAY-9 (as of the snapshot)');

    const liveTableAfter = screen.getByRole('table', { name: 'Jira issues in Payments 4.2' });
    const liveBlockersAfter = screen.getByRole('region', { name: 'Release blocker check' });
    expect(liveTableAfter.textContent).not.toContain('PAY-9');
    expect(liveBlockersAfter.textContent).not.toContain('PAY-9');
    expect(liveTableAfter.textContent).toBe(before.table);
    expect(liveBlockersAfter.textContent).toBe(before.blockers);
    expect(screen.getByText(/visible issues loaded/).textContent).toBe(before.counts);
  });

  it('displays release confidence, itemised deductions, acceptance criteria cards, and updates on refresh', async () => {
    const pay1First = {
      ...blockerIssue,
      jiraContext: normalizeJiraContext(
        { description: null, issuelinks: [] },
        'PAY-1',
        blockerIssue.collectedAt,
      ),
    };
    const laterTime = '2026-11-07T14:00:00.000Z';
    const pay1Next = {
      ...blockerIssue,
      labels: { state: 'available' as const, value: [] },
      collectedAt: laterTime,
      jiraContext: normalizeJiraContext(
        {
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
                content: [{ type: 'text', text: 'Returns HTTP 200 and records an audit event.' }],
              },
            ],
          },
          issuelinks: [],
        },
        'PAY-1',
        laterTime,
      ),
    };
    const firstPage = { ...blockerContext, release, issues: [pay1First] };
    const nextPage = {
      ...blockerContext,
      release,
      collectedAt: laterTime,
      issues: [pay1Next],
      coverage: {
        ...blockerContext.coverage,
        firstCollectedAt: laterTime,
        lastCollectedAt: laterTime,
      },
    };

    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({ ok: true, data: firstPage })
      .mockResolvedValueOnce({ ok: true, data: nextPage });

    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');

    // 100 - 25 (blocker PAY-1) - 5 (missing AC PAY-1) = 70
    expect(
      await screen.findByRole('heading', { name: 'Release confidence: 70 / 100' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Missing acceptance criteria: PAY-1' }),
    ).toBeTruthy();
    expect(screen.getByText('−5 pts')).toBeTruthy();
    expect(screen.getByLabelText('Unavailable evidence').textContent).toContain('Bitbucket');

    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(
      await screen.findByRole('heading', { name: 'Release confidence: 100 / 100' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', { name: 'Missing acceptance criteria: PAY-1' }),
    ).toBeNull();
    expect(screen.getByText('No deductions from evaluated risk rules.')).toBeTruthy();
  });

  it('collects referenced Confluence pages on click, renders stale-requirement findings, and clears on refresh', async () => {
    const firstTime = '2026-12-05T12:00:00.000Z';
    const secondTime = '2026-12-05T13:00:00.000Z';
    const pay1 = {
      ...blockerIssue,
      labels: { state: 'available' as const, value: [] },
      collectedAt: firstTime,
      descriptionReferences: referencesFor(adfDocument(textLink(pageUrl('229702')))),
      jiraContext: normalizeJiraContext(
        {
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
                    text: 'Refund requests validate limits and persist an audit record.',
                  },
                ],
              },
            ],
          },
          issuelinks: [],
        },
        'PAY-1',
        firstTime,
      ),
    };
    const page1 = {
      ...blockerContext,
      release,
      collectedAt: firstTime,
      issues: [pay1],
      coverage: {
        ...blockerContext.coverage,
        firstCollectedAt: firstTime,
        lastCollectedAt: firstTime,
      },
    };
    const page2 = {
      ...page1,
      collectedAt: secondTime,
      issues: [{ ...pay1, collectedAt: secondTime }],
      coverage: {
        ...blockerContext.coverage,
        firstCollectedAt: secondTime,
        lastCollectedAt: secondTime,
      },
    };
    const confluenceResponse = {
      ok: true,
      data: {
        state: 'completed',
        collectedAt: firstTime,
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
              {
                issueId: '101',
                issueKey: 'PAY-1',
                issueUrl: '/browse/PAY-1',
                collectedAt: firstTime,
              },
            ],
            collectedAt: firstTime,
            data: {
              title: { state: 'available', value: 'Legacy Payment Spec' },
              version: { state: 'available', value: 4 },
              ownerId: { state: 'available', value: 'owner-1' },
              modifiedAt: { state: 'available', value: '2026-07-01T10:00:00.000Z' },
              content: { state: 'available', text: 'Old spec text', reasons: [] },
              classification: 'unverified',
            },
            labels: { state: 'not-requested' },
            versions: { state: 'not-requested' },
          },
        ],
      },
    };

    vi.mocked(invoke)
      .mockResolvedValueOnce(options)
      .mockResolvedValueOnce({ ok: true, data: page1 })
      .mockResolvedValueOnce(confluenceResponse)
      .mockResolvedValueOnce({ ok: true, data: { state: 'not-configured' } })
      .mockResolvedValueOnce({ ok: true, data: page2 });

    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    expect(
      await screen.findByRole('heading', { name: 'Release confidence: 100 / 100' }),
    ).toBeTruthy();

    await userEvent.click(
      screen.getByRole('button', { name: 'Collect referenced Confluence pages' }),
    );
    expect(
      await screen.findByRole('heading', {
        name: 'Stale requirement page: Legacy Payment Spec (229702)',
      }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Release confidence: 95 / 100' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    expect(
      await screen.findByRole('heading', { name: 'Release confidence: 100 / 100' }),
    ).toBeTruthy();
    expect(
      screen.queryByRole('heading', {
        name: 'Stale requirement page: Legacy Payment Spec (229702)',
      }),
    ).toBeNull();
  });

  describe('suppressed stale-requirement disclosure', () => {
    const time = '2026-12-08T19:00:00.000Z';
    const PAGE = '4456449';
    const TITLE = 'ADR-80 Multi-Issue Drift Regression Check';
    const acceptanceCriteria = {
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
            { type: 'text', text: 'Refund batches use idempotent identifiers end to end.' },
          ],
        },
      ],
    };
    const releaseIssue = (
      id: string,
      key: string,
      statusCategory: 'done' | 'indeterminate',
      updated: string,
    ) => ({
      ...blockerIssue,
      id,
      key,
      url: `/browse/${key}`,
      status: statusCategory === 'done' ? 'Done' : 'In Progress',
      statusCategory,
      updatedAt: updated,
      labels: { state: 'available' as const, value: [] },
      collectedAt: time,
      descriptionReferences: referencesFor(adfDocument(textLink(pageUrl(PAGE)))),
      jiraContext: normalizeJiraContext(
        { description: acceptanceCriteria, issuelinks: [], updated },
        key,
        time,
      ),
    });
    const at = <T,>(value: T) => ({ state: 'available', value });

    function confluenceFor(
      referencedBy: Array<{ id: string; key: string }>,
      modifiedAt: string,
      version: number,
    ) {
      return {
        ok: true,
        data: {
          state: 'completed',
          collectedAt: time,
          totalReferences: 1,
          fetchedCount: 1,
          cappedCount: 0,
          jiraHasMore: false,
          jiraDescriptionsPartial: false,
          pageStates: [
            {
              state: 'collected',
              pageId: PAGE,
              url: `/wiki/pages/viewpage.action?pageId=${PAGE}`,
              referencedBy: referencedBy.map((item) => ({
                issueId: item.id,
                issueKey: item.key,
                issueUrl: `/browse/${item.key}`,
                collectedAt: time,
              })),
              collectedAt: time,
              data: {
                title: at(TITLE),
                version: at(version),
                ownerId: at('owner-1'),
                modifiedAt: at(modifiedAt),
                content: { state: 'available', text: '## Decision\nUse batches.', reasons: [] },
                classification: 'unverified',
              },
              labels: { state: 'not-requested' },
              versions: {
                state: 'available',
                items: [
                  { number: 3, createdAt: at('2026-12-08T18:54:42.979Z') },
                  { number: 2, createdAt: at('2026-12-08T18:54:32.690Z') },
                  { number: 1, createdAt: at('2026-12-08T18:53:59.618Z') },
                ].slice(3 - version),
                evidence: [],
                coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
                reasons: [],
              },
            },
          ],
        },
      };
    }

    function pageWith(issuesOnPage: ReturnType<typeof releaseIssue>[]) {
      return {
        ok: true,
        data: {
          ...blockerContext,
          release,
          collectedAt: time,
          issues: issuesOnPage,
          coverage: {
            ...blockerContext.coverage,
            uniqueIssuesLoaded: issuesOnPage.length,
            firstCollectedAt: time,
            lastCollectedAt: time,
          },
        },
      };
    }

    async function collect() {
      render(<App />);
      await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
      await userEvent.click(
        await screen.findByRole('button', { name: 'Collect referenced Confluence pages' }),
      );
      await screen.findByRole('button', { name: 'Refresh referenced Confluence pages' });
    }

    it('discloses a stale match suppressed by the stronger decision-change finding', async () => {
      const done = releaseIssue('201', 'PAY-201', 'done', '2026-12-08T18:54:13.304Z');
      const work = releaseIssue('202', 'PAY-202', 'indeterminate', '2026-12-08T18:54:27.875Z');
      vi.mocked(invoke)
        .mockResolvedValueOnce(options)
        .mockResolvedValueOnce(pageWith([done, work]))
        .mockResolvedValueOnce(
          confluenceFor(
            [
              { id: '201', key: 'PAY-201' },
              { id: '202', key: 'PAY-202' },
            ],
            '2026-12-08T18:54:42.979Z',
            3,
          ),
        );
      await collect();

      // Score is unchanged: one −10 decision-change deduction, no −5 stale deduction.
      expect(screen.getByRole('heading', { name: 'Release confidence: 90 / 100' })).toBeTruthy();
      const staleness = screen.getByRole('region', { name: 'Requirements staleness check' });
      expect(staleness.textContent).toContain(
        'Requirements staleness: 1 evaluated · 0 not evaluated · 1 suppressed (cap: 5 referenced pages)',
      );
      expect(staleness.textContent).not.toContain('No stale requirement pages detected');
      expect(
        within(staleness).queryByRole('heading', { name: /Stale requirement page/ }),
      ).toBeNull();
      const note = within(staleness).getByRole('note', {
        name: 'Suppressed stale requirement matches',
      });
      expect(note.textContent).toContain(
        '1 stale requirement match was suppressed because a stronger decision-change finding applies to the same page.',
      );
      expect(note.textContent).toContain('Not deducted (−5 pts).');

      await userEvent.click(within(note).getByRole('button', { name: `${TITLE} (${PAGE})` }));
      expect(router.open).toHaveBeenCalledWith(`/wiki/pages/viewpage.action?pageId=${PAGE}`);

      expect(note.textContent).toContain(
        'The stale match is not deducted so the same page change is not counted twice; the decision-change deduction applies instead.',
      );

      // jsdom implements neither scrolling API; stub both to assert containment.
      const scrollIntoView = vi.fn();
      Element.prototype.scrollIntoView = scrollIntoView;
      const windowScrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
      try {
        const strongerTitle = `Decision or specification changed after work began: ${TITLE} (${PAGE})`;
        await userEvent.click(within(note).getByRole('button', { name: strongerTitle }));
        const strongerCard = screen.getByRole('heading', { name: strongerTitle }).closest('li');
        expect(strongerCard).toBeTruthy();
        expect(document.activeElement).toBe(strongerCard);
        expect(strongerCard?.getAttribute('data-highlighted')).toBe('true');
        expect(scrollIntoView).not.toHaveBeenCalled();
        expect(windowScrollTo).toHaveBeenCalledTimes(1);
        // Score and deductions are unaffected by navigation.
        expect(screen.getByRole('heading', { name: 'Release confidence: 90 / 100' })).toBeTruthy();
      } finally {
        windowScrollTo.mockRestore();
      }
    });

    it.each([
      ['configured', 1],
      ['not-configured', 0],
    ])('with AI %s, shows %i AI sections after pages are collected', async (state, count) => {
      vi.mocked(invoke)
        .mockResolvedValueOnce(options)
        .mockResolvedValueOnce(
          pageWith([releaseIssue('201', 'PAY-201', 'done', '2026-12-08T18:54:13.304Z')]),
        )
        .mockResolvedValueOnce(
          confluenceFor([{ id: '201', key: 'PAY-201' }], '2026-12-08T18:54:42.979Z', 3),
        )
        .mockResolvedValueOnce({ ok: true, data: { state, promptVersion: 'v' } });
      await collect();
      await waitFor(() => {
        expect(invoke).toHaveBeenLastCalledWith('getClaimAnalysisStatus', {});
        expect(screen.queryAllByRole('button', { name: 'Analyze decision claims' })).toHaveLength(
          count,
        );
      });
    });

    it('keeps "No stale requirement pages detected" only when nothing matched', async () => {
      // The page was last changed before both issues' updates: no stale match, no drift.
      const done = releaseIssue('201', 'PAY-201', 'done', '2026-12-08T18:54:13.304Z');
      vi.mocked(invoke)
        .mockResolvedValueOnce(options)
        .mockResolvedValueOnce(pageWith([done]))
        .mockResolvedValueOnce(
          confluenceFor([{ id: '201', key: 'PAY-201' }], '2026-12-08T18:53:59.618Z', 1),
        );
      await collect();

      expect(screen.getByRole('heading', { name: 'Release confidence: 100 / 100' })).toBeTruthy();
      const staleness = screen.getByRole('region', { name: 'Requirements staleness check' });
      expect(staleness.textContent).toContain(
        'No stale requirement pages detected within the 90-day or post-completion policy.',
      );
      expect(staleness.textContent).not.toContain('suppressed');
      expect(
        within(staleness).queryByRole('note', { name: 'Suppressed stale requirement matches' }),
      ).toBeNull();
    });
  });
});
