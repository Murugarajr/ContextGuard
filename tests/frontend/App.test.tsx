// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke, router } from '@forge/bridge';
import App from '../../src/frontend/App';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
  router: { open: vi.fn().mockResolvedValue(undefined) },
}));

const release = { kind: 'version', id: '42', title: 'Payments 4.2', status: 'Unreleased' };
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
      },
    ],
    collectedAt: '2026-11-03T12:00:00Z',
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe('project page', () => {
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
      .mockResolvedValueOnce({ ...issues, data: { ...issues.data, nextPageToken: 'next' } })
      .mockResolvedValueOnce({
        ...issues,
        data: {
          ...issues.data,
          issues: [
            ...issues.data.issues,
            { ...issues.data.issues[0], id: '102', key: 'PAY-2', summary: 'Confirm rollout' },
          ],
        },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.click(await screen.findByRole('button', { name: 'Load more issues' }));
    expect(await screen.findByText('Confirm rollout')).toBeTruthy();
    expect(screen.getAllByText('Verify receipt')).toHaveLength(1);
    expect(screen.getByText(/2 visible issues loaded/)).toBeTruthy();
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
      .mockResolvedValueOnce({ ...issues, data: { ...issues.data, issues: [] } });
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
        data: { ...issues.data, release: secondRelease, issues: [] },
      });
    render(<App />);
    await userEvent.selectOptions(await screen.findByLabelText('Release'), 'version:42');
    await userEvent.selectOptions(screen.getByLabelText('Release'), 'version:43');
    await screen.findByText('No visible issues in this release');
    resolveFirst(issues);
    await waitFor(() => expect(screen.queryByText('Verify receipt')).toBeNull());
    expect(screen.getByRole('heading', { name: 'Payments 4.3' })).toBeTruthy();
  });
});
