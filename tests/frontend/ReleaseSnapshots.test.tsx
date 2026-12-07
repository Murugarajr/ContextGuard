// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import { ReleaseSnapshots, snapshotAge } from '../../src/frontend/components/ReleaseSnapshots';
import type { SnapshotIssue, SnapshotSummary, SnapshotView } from '../../src/shared/types/snapshot';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const release = { kind: 'version' as const, id: '42' };
const ok = (data: unknown) => ({ ok: true, data });
const summary = (
  id: string,
  days: number,
  extra: Partial<SnapshotSummary> = {},
): SnapshotSummary => ({
  snapshotId: `${String(NOW - days * 86_400_000).padStart(15, '0')}-${id.repeat(32)}`,
  savedAt: new Date(NOW - days * 86_400_000).toISOString(),
  expiresAt: new Date(NOW + (90 - days) * 86_400_000).toISOString(),
  issueCount: 2,
  hasMore: false,
  ...extra,
});
const issue = (id: string, extra: Partial<SnapshotIssue> = {}): SnapshotIssue => ({
  id,
  key: `PAY-${id}`,
  summary: `Saved summary ${id}`,
  status: 'In progress',
  type: 'Task',
  labels: { state: 'available', value: [] },
  resolution: { state: 'available', value: null },
  url: `/browse/PAY-${id}`,
  collectedAt: '2026-11-07T12:00:00.000Z',
  ...extra,
});
const view = (extra: Partial<SnapshotView> = {}): SnapshotView => ({
  snapshotId: summary('a', 5).snapshotId,
  release: { kind: 'version', id: '42', title: 'Payments 4.2', status: 'Unreleased' },
  savedAt: summary('a', 5).savedAt,
  expiresAt: summary('a', 5).expiresAt,
  coverage: {
    pagesRetrieved: 1,
    issuesSaved: 2,
    hasMore: false,
    firstCollectedAt: '2026-11-07T12:00:00.000Z',
    lastCollectedAt: '2026-11-07T12:00:00.000Z',
  },
  issues: [issue('1'), issue('2')],
  hiddenCount: 0,
  ...extra,
});
const renderPanel = () => render(<ReleaseSnapshots release={release} now={() => NOW} />);
const listed = (extra: Record<string, unknown> = {}) =>
  ok({
    state: 'available',
    snapshots: [],
    unreadable: [],
    expiredCount: 0,
    moreStored: false,
    ...extra,
  });

async function showList(response: unknown) {
  vi.mocked(invoke).mockResolvedValueOnce(response);
  await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
}

describe('saved snapshots panel', () => {
  it('states every limitation and makes no request until the user asks', () => {
    renderPanel();
    const limits = screen.getByRole('list', { name: 'Snapshot limitations' }).textContent ?? '';
    expect(limits).toContain('Saved summaries and fields are not re-checked');
    expect(limits).toContain('Any user with access to this project can delete any snapshot.');
    expect(limits).toContain('Who saved a snapshot is not recorded.');
    expect(limits).toContain('Assignees and other people are not saved.');
    expect(limits).toContain('expire after 90 days');
    expect(limits).toContain('after the app is uninstalled is unverified');
    expect(screen.getByText(/It is never current Jira data\./)).toBeTruthy();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('distinguishes an empty list from unavailable or rate-limited storage', async () => {
    renderPanel();
    await showList(listed());
    expect(await screen.findByText('No saved snapshots for this release.')).toBeTruthy();
    expect(invoke).toHaveBeenCalledWith('listSnapshots', { release });
    cleanup();

    renderPanel();
    await showList(ok({ state: 'storage-unavailable' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Snapshots are unavailable: storage could not be read.',
    );
    expect(screen.queryByText('No saved snapshots for this release.')).toBeNull();
    cleanup();

    renderPanel();
    await showList(ok({ state: 'rate-limited' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'the storage rate limit was reached',
    );
  });

  it('lists snapshots with age, partial coverage, unreadable entries and expired counts', async () => {
    renderPanel();
    const damaged = summary('c', 1).snapshotId;
    await showList(
      listed({
        snapshots: [summary('a', 5, { hasMore: true, issueCount: 100 }), summary('b', 0)],
        unreadable: [damaged],
        expiredCount: 2,
        moreStored: true,
      }),
    );
    const list = await screen.findByRole('list', { name: 'Saved snapshot list' });
    expect(list.textContent).toContain('5 days ago');
    expect(list.textContent).toContain('100 issues (partial)');
    expect(list.textContent).toContain('just now');
    expect(list.textContent).toContain(
      "This snapshot can't be displayed (unsupported or damaged format).",
    );
    expect(screen.getByText('2 expired snapshots are no longer shown.')).toBeTruthy();
    expect(screen.getByText('More snapshots are stored than can be listed here.')).toBeTruthy();
  });

  it('shows a viewed snapshot as historical, never as current, with hidden and partial notes', async () => {
    renderPanel();
    await showList(listed({ snapshots: [summary('a', 5)] }));
    vi.mocked(invoke).mockResolvedValueOnce(
      ok({
        state: 'available',
        snapshot: view({
          issues: [
            issue('1', { labels: { state: 'available', value: ['release-blocker'] } }),
            issue('2'),
          ],
          hiddenCount: 3,
          coverage: { ...view().coverage, hasMore: true, issuesSaved: 5 },
        }),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    const details = await screen.findByRole('region', { name: 'Saved snapshot details' });
    expect(within(details).getByRole('note').textContent).toMatch(
      /Saved snapshot — .* \(5 days ago\)\. This is not current Jira data\./,
    );
    expect(details.textContent).toContain(
      '3 saved issues are not shown because they are no longer visible to you.',
    );
    expect(details.textContent).toContain(
      'Jira reported more issues in this release when it was saved.',
    );
    expect(details.textContent).toContain('Unresolved release blocker: PAY-1 (as of the snapshot)');
    expect(details.textContent).toContain('This is not a current result.');
    expect(within(details).getByText('Saved summary 2')).toBeTruthy();
    expect(within(details).queryByText(/assignee/i)).toBeNull();
    expect(invoke).toHaveBeenLastCalledWith('getSnapshot', {
      release,
      snapshotId: summary('a', 5).snapshotId,
    });
  });

  it.each([
    [{ state: 'not-found' }, 'This snapshot no longer exists or has expired.'],
    [{ state: 'unreadable' }, "This snapshot can't be displayed (unsupported or damaged format)."],
    [{ state: 'storage-unavailable' }, 'Snapshots are unavailable: storage could not be read.'],
    [{ state: 'rate-limited' }, 'the storage rate limit was reached'],
  ])('explains a view result of %j instead of showing anything empty', async (result, message) => {
    renderPanel();
    await showList(listed({ snapshots: [summary('a', 5)] }));
    vi.mocked(invoke).mockResolvedValueOnce(ok(result));
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(screen.queryByRole('region', { name: 'Saved snapshot details' })).toBeNull();
  });

  it('reports a request-level denial on view without showing saved content', async () => {
    renderPanel();
    await showList(listed({ snapshots: [summary('a', 5)] }));
    vi.mocked(invoke).mockResolvedValueOnce({
      ok: false,
      error: {
        code: 'PERMISSION_DENIED',
        message: 'You need Browse Projects permission to view this release.',
      },
    });
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Saved snapshot could not be shown: You need Browse Projects permission',
    );
    expect(screen.queryByText('Saved summary 1')).toBeNull();
  });

  it.each([
    [
      { state: 'refused', reason: 'limit-reached' },
      'this release already has 10 saved snapshots. Delete an older snapshot first.',
    ],
    [
      { state: 'refused', reason: 'too-large' },
      'Snapshot not saved: this release is too large to store.',
    ],
    [{ state: 'storage-unavailable' }, 'Snapshot not saved: storage could not be written.'],
    [{ state: 'rate-limited' }, 'Snapshot not saved: the storage rate limit was reached.'],
  ])('explains a save result of %j', async (result, message) => {
    renderPanel();
    vi.mocked(invoke).mockResolvedValueOnce(ok(result));
    await userEvent.click(screen.getByRole('button', { name: 'Save snapshot' }));
    expect((await screen.findByRole('status')).textContent).toContain(message);
    expect(invoke).toHaveBeenCalledWith('saveSnapshot', { release });
  });

  it('shows a saved snapshot in the loaded list at once', async () => {
    renderPanel();
    await showList(listed());
    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'saved', snapshot: summary('d', 0) }));
    await userEvent.click(screen.getByRole('button', { name: 'Save snapshot' }));
    expect(
      (await screen.findByText(/Snapshot saved\. The saved list can take a moment to update\./))
        .textContent,
    ).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Saved snapshot list' }).textContent).toContain(
      'just now',
    );
  });

  it('deletes only after confirmation, and can be cancelled', async () => {
    renderPanel();
    const target = summary('a', 5);
    await showList(listed({ snapshots: [target] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(screen.getByText(/Delete this snapshot for everyone\?/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(invoke).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'deleted' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(await screen.findByText('Snapshot deleted.')).toBeTruthy();
    expect(invoke).toHaveBeenLastCalledWith('deleteSnapshot', {
      release,
      snapshotId: target.snapshotId,
    });
    expect(screen.getByText('No saved snapshots for this release.')).toBeTruthy();
  });

  it('keeps the snapshot listed when deletion fails', async () => {
    renderPanel();
    await showList(listed({ snapshots: [summary('a', 5)] }));
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'storage-unavailable' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
    expect(
      await screen.findByText(
        'Snapshot not deleted: storage could not be written. Try again later.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'View' })).toBeTruthy();
  });
});

describe('saved snapshot rendering safety', () => {
  it('renders saved summaries containing HTML as literal text, creating no img or script element', async () => {
    const imgPayload = '<img src=x onerror=alert(1)>';
    const scriptPayload = '<script>alert(1)</script>';
    renderPanel();
    await showList(listed({ snapshots: [summary('a', 5)] }));
    vi.mocked(invoke).mockResolvedValueOnce(
      ok({
        state: 'available',
        snapshot: view({
          issues: [issue('1', { summary: imgPayload }), issue('2', { summary: scriptPayload })],
        }),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    const details = await screen.findByRole('region', { name: 'Saved snapshot details' });
    expect(within(details).getByText(imgPayload)).toBeTruthy();
    expect(within(details).getByText(scriptPayload)).toBeTruthy();
    expect(details.querySelector('img')).toBeNull();
    expect(details.querySelector('script')).toBeNull();
    expect(details.querySelector('[onerror]')).toBeNull();
    expect(globalThis.document.querySelector('img, script')).toBeNull();
  });

  it('shows linked blockers and unavailable or not-evaluated disclosures in snapshot view', async () => {
    renderPanel();
    await showList(listed({ snapshots: [summary('a', 5)] }));
    vi.mocked(invoke).mockResolvedValueOnce(
      ok({
        state: 'available',
        snapshot: view({
          issues: [issue('113'), issue('114')],
          linkedBlockers: {
            linkEvidence: 'available',
            findings: [
              {
                id: '113:114',
                issueId: '113',
                issueKey: 'PAY-113',
                blockerIssueId: '114',
                blockerIssueKey: 'PAY-114',
                blockerStatus: 'To Do',
                relationship: 'blocks',
              },
            ],
            notEvaluated: [
              {
                issueId: '113',
                issueKey: 'PAY-113',
                targetIssueId: '117',
                targetIssueKey: 'PAY-117',
                scope: 'PAY-113 -> PAY-117',
                reason: 'Linked blocker PAY-117 is outside the collected release context.',
              },
            ],
          },
        }),
      }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    const details = await screen.findByRole('region', { name: 'Saved snapshot details' });
    expect(within(details).getByText('Linked blockers as of this snapshot')).toBeTruthy();
    expect(
      within(details).getByText('PAY-114 blocks PAY-113 (To Do, as of the snapshot)'),
    ).toBeTruthy();
    await userEvent.click(
      within(details).getByText('Not-evaluated linked blockers as of this snapshot: 1'),
    );
    expect(within(details).getByText(/PAY-113 -> PAY-117/)).toBeTruthy();
  });
});

describe('snapshotAge', () => {
  it.each([
    [0, 'just now'],
    [60_000, '1 minute ago'],
    [2 * 3_600_000, '2 hours ago'],
    [86_400_000, '1 day ago'],
    [5 * 86_400_000, '5 days ago'],
  ])('describes an age of %i ms as %s', (age, text) => {
    expect(snapshotAge(new Date(NOW - age).toISOString(), NOW)).toBe(text);
  });
});
