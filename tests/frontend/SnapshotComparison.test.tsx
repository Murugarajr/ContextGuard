// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import { ReleaseSnapshots } from '../../src/frontend/components/ReleaseSnapshots';
import type {
  SnapshotComparison,
  SnapshotIssue,
  SnapshotSummary,
  SnapshotView,
} from '../../src/shared/types/snapshot';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const release = { kind: 'version' as const, id: '42' };
const ok = (data: unknown) => ({ ok: true, data });
const savedAt = new Date(NOW - 5 * 86_400_000).toISOString();
const summary = (letter: string): SnapshotSummary => ({
  snapshotId: `${String(NOW - 5 * 86_400_000).padStart(15, '0')}-${letter.repeat(32)}`,
  savedAt,
  expiresAt: new Date(NOW + 85 * 86_400_000).toISOString(),
  issueCount: 1,
  hasMore: false,
});
const issue = (id: string, extra: Partial<SnapshotIssue> = {}): SnapshotIssue => ({
  id,
  key: `PAY-${id}`,
  summary: `Summary ${id}`,
  status: 'To Do',
  type: 'Task',
  labels: { state: 'available', value: [] },
  resolution: { state: 'available', value: null },
  url: `/browse/PAY-${id}`,
  collectedAt: savedAt,
  ...extra,
});
const view = (letter = 'a'): SnapshotView => ({
  snapshotId: summary(letter).snapshotId,
  release: { kind: 'version', id: '42', title: 'Payments 4.2', status: 'Unreleased' },
  savedAt,
  expiresAt: summary(letter).expiresAt,
  coverage: {
    pagesRetrieved: 1,
    issuesSaved: 1,
    hasMore: false,
    firstCollectedAt: savedAt,
    lastCollectedAt: savedAt,
  },
  issues: [issue('1')],
  hiddenCount: 0,
});
const comparison = (extra: Partial<SnapshotComparison> = {}): SnapshotComparison => ({
  snapshotId: summary('a').snapshotId,
  savedAt,
  snapshotPartial: false,
  current: {
    firstCollectedAt: '2026-11-12T11:59:00.000Z',
    lastCollectedAt: '2026-11-12T11:59:00.000Z',
    pagesRetrieved: 1,
    partial: false,
  },
  added: [],
  removed: [],
  removedSuppressed: false,
  notFoundInLoadedCount: 0,
  changed: [],
  unchangedCount: 1,
  hiddenCount: 0,
  blockers: { newKeys: [], clearedKeys: [], unchangedKeys: [], leftReleaseKeys: [] },
  ...extra,
});
const listed = (...letters: string[]) =>
  ok({
    state: 'available',
    snapshots: letters.map(summary),
    unreadable: [],
    expiredCount: 0,
    moreStored: false,
  });

async function openSnapshot(letter = 'a') {
  render(<ReleaseSnapshots release={release} now={() => NOW} />);
  vi.mocked(invoke).mockResolvedValueOnce(listed(letter));
  await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
  vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'available', snapshot: view(letter) }));
  await userEvent.click(await screen.findByRole('button', { name: 'View' }));
  await screen.findByRole('region', { name: 'Saved snapshot details' });
}

async function compareWith(response: unknown) {
  vi.mocked(invoke).mockResolvedValueOnce(response);
  await userEvent.click(screen.getByRole('button', { name: 'Compare with current' }));
}

const region = () => screen.findByRole('region', { name: 'Snapshot comparison' });

describe('snapshot comparison panel', () => {
  it('makes no comparison request until the user clicks, then sends only the release and ID', async () => {
    await openSnapshot();
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(vi.mocked(invoke).mock.calls.map((call) => call[0])).not.toContain('compareSnapshot');
    await compareWith(ok({ state: 'available', comparison: comparison() }));
    await region();
    expect(invoke).toHaveBeenLastCalledWith('compareSnapshot', {
      release,
      snapshotId: summary('a').snapshotId,
    });
  });

  it('labels both sides with timestamps and states "no differences" only for a complete comparison', async () => {
    await openSnapshot();
    await compareWith(ok({ state: 'available', comparison: comparison() }));
    const text = (await region()).textContent ?? '';
    expect(text).toMatch(/Snapshot saved .+ \(5 days ago\) compared with Jira collected .+\./);
    expect(text).toContain('Jira search may lag recent edits.');
    expect(text).not.toMatch(/\bcurrent\b/i);
    expect(text).toContain('0 added · 0 no longer in this release · 0 changed · 1 unchanged');
    expect(text).toContain('No differences between the snapshot and the issues collected now.');
  });

  it('labels partial coverage, suppresses "no longer in this release", and never claims no differences', async () => {
    await openSnapshot();
    await compareWith(
      ok({
        state: 'available',
        comparison: comparison({
          current: { ...comparison().current, pagesRetrieved: 2, partial: true },
          removedSuppressed: true,
          notFoundInLoadedCount: 1,
          unchangedCount: 0,
        }),
      }),
    );
    const panel = await region();
    expect(within(panel).getByRole('alert').textContent).toContain(
      'Partial: the current release has more issues than were loaded (2 pages). Issues no longer in this release are not reported. 1 saved issue was not found on the loaded pages.',
    );
    expect(panel.textContent).toContain(
      'No longer in this release: not reported, because not every current issue was loaded.',
    );
    expect(panel.textContent).not.toContain('No differences');
  });

  it('counts hidden issues without content, and never claims no differences when some are hidden', async () => {
    await openSnapshot();
    await compareWith(
      ok({ state: 'available', comparison: comparison({ hiddenCount: 2, unchangedCount: 0 }) }),
    );
    const text = (await region()).textContent ?? '';
    expect(text).toContain(
      "2 saved issues can't be compared because they are no longer visible to you.",
    );
    expect(text).not.toContain('No differences');
  });

  it('shows added, removed, changed (both texts) and blocker changes, with no person fields', async () => {
    await openSnapshot();
    await compareWith(
      ok({
        state: 'available',
        comparison: comparison({
          snapshotPartial: true,
          added: [issue('4', { summary: 'Brand new work', status: 'In progress' })],
          removed: [issue('3', { summary: 'Moved out' })],
          changed: [
            {
              issue: issue('2', { summary: 'After text' }),
              changes: [
                { field: 'summary', before: 'Before text', after: 'After text' },
                { field: 'resolution', before: 'Unresolved', after: 'Done' },
              ],
            },
          ],
          unchangedCount: 0,
          blockers: {
            newKeys: ['PAY-4'],
            clearedKeys: ['PAY-2'],
            unchangedKeys: ['PAY-1'],
            leftReleaseKeys: ['PAY-3'],
          },
        }),
      }),
    );
    const panel = await region();
    const text = panel.textContent ?? '';
    expect(text).toContain('1 added · 1 no longer in this release · 1 changed · 0 unchanged');
    expect(text).toContain('PAY-4 — Brand new work (In progress)');
    expect(text).toContain('PAY-3 — Moved out (as saved)');
    expect(text).toContain('New blockers: PAY-4');
    expect(text).toContain('No longer blockers: PAY-2');
    expect(text).toContain('Blockers that left the release: PAY-3');
    expect(text).toContain('Still blockers: PAY-1');
    expect(text).toContain('issues shown as added may already have been in the release');
    const rows = within(panel)
      .getAllByRole('row')
      .slice(1)
      .map((row) =>
        within(row)
          .getAllByRole('cell')
          .map((cell) => cell.textContent),
      );
    expect(rows).toEqual([
      ['PAY-2', 'Summary', 'Before text', 'After text'],
      ['PAY-2', 'Resolution', 'Unresolved', 'Done'],
    ]);
    expect(text).not.toMatch(/assignee|owner/i);
  });

  it.each([
    [
      { state: 'not-found' },
      'Comparison unavailable: this snapshot no longer exists or has expired.',
    ],
    [{ state: 'unreadable' }, "Comparison unavailable: this snapshot can't be displayed"],
    [{ state: 'storage-unavailable' }, 'Comparison unavailable: storage could not be read.'],
    [{ state: 'rate-limited' }, 'Comparison unavailable: the storage rate limit was reached.'],
  ])(
    'explains a comparison result of %j instead of showing anything empty',
    async (result, message) => {
      await openSnapshot();
      await compareWith(ok(result));
      expect((await screen.findByRole('alert')).textContent).toContain(message);
      expect(screen.queryByRole('region', { name: 'Snapshot comparison' })).toBeNull();
    },
  );

  it('reports a failed current collection explicitly and shows no partial comparison', async () => {
    await openSnapshot();
    await compareWith({
      ok: false,
      error: { code: 'UPSTREAM_ERROR', message: 'Jira could not be reached. Try again.' },
    });
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Comparison unavailable: current Jira data could not be loaded. Jira could not be reached.',
    );
    expect(screen.queryByRole('region', { name: 'Snapshot comparison' })).toBeNull();
  });

  it('renders compared text containing HTML as literal text, creating no img or script element', async () => {
    await openSnapshot();
    const html = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    await compareWith(
      ok({
        state: 'available',
        comparison: comparison({
          added: [issue('9', { summary: html })],
          changed: [
            { issue: issue('1'), changes: [{ field: 'summary', before: html, after: html }] },
          ],
        }),
      }),
    );
    const panel = await region();
    expect(panel.querySelector('img')).toBeNull();
    expect(panel.querySelector('script')).toBeNull();
    expect(panel.textContent).toContain(html);
  });

  it('drops a comparison that finishes after another snapshot was opened', async () => {
    render(<ReleaseSnapshots release={release} now={() => NOW} />);
    vi.mocked(invoke).mockResolvedValueOnce(listed('a', 'b'));
    await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'available', snapshot: view('a') }));
    await userEvent.click((await screen.findAllByRole('button', { name: 'View' }))[0]!);
    await screen.findByRole('region', { name: 'Saved snapshot details' });

    let finish: (value: unknown) => void = () => undefined;
    vi.mocked(invoke).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(screen.getByRole('button', { name: 'Compare with current' }));
    expect(screen.getByRole('status').textContent).toContain('Collecting current Jira data');

    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'available', snapshot: view('b') }));
    await userEvent.click(screen.getAllByRole('button', { name: 'View' })[1]!);
    await screen.findByRole('button', { name: 'Compare with current' });
    finish(ok({ state: 'available', comparison: comparison({ unchangedCount: 7 }) }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('region', { name: 'Snapshot comparison' })).toBeNull();
    expect(document.body.textContent).not.toContain('7 unchanged');
  });

  it('drops a pending comparison when the release changes (keyed panel)', async () => {
    const { rerender } = render(
      <ReleaseSnapshots key="version:42" release={release} now={() => NOW} />,
    );
    vi.mocked(invoke).mockResolvedValueOnce(listed('a'));
    await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'available', snapshot: view('a') }));
    await userEvent.click(await screen.findByRole('button', { name: 'View' }));
    await screen.findByRole('region', { name: 'Saved snapshot details' });
    let finish: (value: unknown) => void = () => undefined;
    vi.mocked(invoke).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.click(screen.getByRole('button', { name: 'Compare with current' }));

    rerender(
      <ReleaseSnapshots key="version:43" release={{ kind: 'version', id: '43' }} now={() => NOW} />,
    );
    finish(ok({ state: 'available', comparison: comparison({ unchangedCount: 7 }) }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('region', { name: 'Snapshot comparison' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Saved snapshot details' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show saved snapshots' })).toBeTruthy();
  });

  it('clears the comparison when the snapshot is closed', async () => {
    await openSnapshot();
    await compareWith(ok({ state: 'available', comparison: comparison() }));
    await region();
    await userEvent.click(screen.getByRole('button', { name: 'Close snapshot' }));
    expect(screen.queryByRole('region', { name: 'Snapshot comparison' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Compare with current' })).toBeNull();
  });

  it('renders linked-blocker changes, not-evaluated items, and unavailable disclosures without false no-differences', async () => {
    await openSnapshot();
    await compareWith(
      ok({
        state: 'available',
        comparison: comparison({
          unchangedCount: 2,
          linkedBlockers: {
            added: [
              {
                pairId: '115:116',
                issueKey: 'PAY-115',
                blockerIssueKey: 'PAY-116',
                label: 'PAY-116 blocks PAY-115',
              },
            ],
            cleared: [
              {
                pairId: '113:114',
                issueKey: 'PAY-113',
                blockerIssueKey: 'PAY-114',
                label: 'PAY-114 blocks PAY-113',
              },
            ],
            unchanged: [
              {
                pairId: '101:102',
                issueKey: 'PAY-101',
                blockerIssueKey: 'PAY-102',
                label: 'PAY-102 blocks PAY-101',
              },
            ],
            leftRelease: [],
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
            unavailableEvidence: [],
          },
        }),
      }),
    );
    const panel = await region();
    const text = panel.textContent ?? '';
    expect(text).toContain('Linked blocker check change');
    expect(text).toContain('New linked blockers: PAY-116 blocks PAY-115');
    expect(text).toContain('No longer linked blockers: PAY-114 blocks PAY-113');
    expect(text).toContain('Still linked blockers: PAY-102 blocks PAY-101');
    expect(text).not.toContain('No differences');
    await userEvent.click(within(panel).getByText('Not-evaluated linked blockers: 1 item'));
    expect(panel.textContent).toContain(
      'PAY-113 -> PAY-117: Linked blocker PAY-117 is outside the collected release context.',
    );

    // Unavailable saved linked-blocker evidence also prevents false "no differences".
    await compareWith(
      ok({
        state: 'available',
        comparison: comparison({
          linkedBlockers: {
            added: [],
            cleared: [],
            unchanged: [],
            leftRelease: [],
            notEvaluated: [],
            unavailableEvidence: [
              'Saved snapshot does not contain linked-blocker evidence; linked-blocker changes cannot be confirmed against it.',
            ],
          },
        }),
      }),
    );
    const legacyPanel = await region();
    expect(legacyPanel.textContent).toContain('does not contain linked-blocker evidence');
    expect(legacyPanel.textContent).not.toContain('No differences');
  });

  it('renders commitment and scope drift findings inside snapshot comparisons', async () => {
    await openSnapshot();
    await compareWith(
      ok({
        state: 'available',
        comparison: comparison({
          changed: [
            {
              issue: issue('101', { status: 'In Progress', statusCategory: 'indeterminate' }),
              changes: [
                { field: 'statusCategory', before: 'done', after: 'indeterminate' },
                { field: 'status', before: 'Done', after: 'In Progress' },
              ],
            },
          ],
          blockers: {
            newKeys: ['PAY-101'],
            clearedKeys: [],
            unchangedKeys: [],
            leftReleaseKeys: [],
          },
        }),
      }),
    );

    const panel = await region();
    expect(panel.textContent).toContain('Commitment and scope drift');
    expect(panel.textContent).toContain('Completion regression: PAY-101');
    expect(panel.textContent).toContain('Release blocker added since snapshot: PAY-101');
  });
});
