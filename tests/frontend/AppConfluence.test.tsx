// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import App from '../../src/frontend/App';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';
import { collectionFixture } from '../fixtures/confluence';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  router: { open: vi.fn().mockResolvedValue(undefined) },
  view: {
    getContext: vi.fn().mockResolvedValue({ siteUrl: 'https://contextguard-dev.atlassian.net' }),
  },
}));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);
const jiraPage = {
  ...blockerContext,
  issues: [
    { ...blockerIssue, descriptionReferences: referencesFor(document(textLink(pageUrl('123')))) },
    {
      ...blockerIssue,
      id: '102',
      key: 'PAY-2',
      summary: 'Review refund processing requirements',
      labels: { state: 'available' as const, value: [] },
      descriptionReferences: referencesFor(null),
    },
  ],
  coverage: { ...blockerContext.coverage, uniqueIssuesLoaded: 2 },
};

describe('Jira and selected Confluence integration', () => {
  it('keeps PAY-style fix-version issues and the one blocker visible when optional Confluence is unavailable', async () => {
    const fixture = await collectionFixture();
    vi.mocked(invoke).mockImplementation(async (name) => ({
      ok: true,
      data:
        name === 'listReleases'
          ? { releases: [jiraPage.release] }
          : name === 'getReleaseIssues'
            ? jiraPage
            : {
                ...fixture,
                page: {
                  state: 'unavailable',
                  reason: 'not-connected',
                  attemptedAt: '2026-11-07T13:00:00Z',
                },
                labels: { state: 'not-requested' },
                versions: { state: 'not-requested' },
              },
    }));
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
    expect(screen.getByText('Review refund processing requirements')).toBeTruthy();
    await userEvent.click(screen.getByText('Context details for PAY-1'));
    await userEvent.click(await screen.findByRole('button', { name: 'Collect selected page' }));
    expect(
      await screen.findByText(/runtime installation context reports no Confluence connection/),
    ).toBeTruthy();
    expect(
      screen.getAllByRole('heading', { name: 'Unresolved release blocker: PAY-1' }),
    ).toHaveLength(1);
    expect(
      screen.getByText('2 evaluated · 0 not evaluated · 2 retrieved visible issues'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: /^PAY-2$/ })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
    expect(screen.queryByText(/runtime installation context reports/)).toBeNull();
    expect(screen.getByText('Not requested. Target content was not collected.')).toBeTruthy();
  });
  it('does not restore an old Confluence completion after a Jira refresh replaces its description reference', async () => {
    let resolve!: (value: unknown) => void;
    let refreshed = false;
    const pending = new Promise((yes) => {
      resolve = yes;
    });
    vi.mocked(invoke).mockImplementation(async (name) => {
      if (name === 'listReleases') return { ok: true, data: { releases: [jiraPage.release] } };
      if (name === 'getConfluencePage') return pending;
      return {
        ok: true,
        data: refreshed
          ? {
              ...jiraPage,
              issues: [{ ...blockerIssue, descriptionReferences: referencesFor(null) }],
            }
          : jiraPage,
      };
    });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:10000');
    await userEvent.click(await screen.findByText('Context details for PAY-1'));
    await userEvent.click(await screen.findByRole('button', { name: 'Collect selected page' }));
    refreshed = true;
    await userEvent.click(screen.getByRole('button', { name: 'Refresh issues' }));
    await screen.findByRole('heading', { name: 'Unresolved release blocker: PAY-1' });
    await act(async () => resolve({ ok: true, data: await collectionFixture() }));
    expect(screen.queryByText(/123 · Fixture page/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Collect selected page' })).toBeNull();
    expect(
      screen.getByText('No supported Confluence references in this collected description.'),
    ).toBeTruthy();
  });
});
