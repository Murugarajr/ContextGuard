// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import { ReleaseSnapshots } from '../../src/frontend/components/ReleaseSnapshots';
import type {
  SnapshotIssue,
  SnapshotPairComparison,
  SnapshotSummary,
  SnapshotView,
} from '../../src/shared/types/snapshot';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const DAY = 86_400_000;
const release = { kind: 'version' as const, id: '42' };
const ok = (data: unknown) => ({ ok: true, data });
const DAYS = { a: 5, b: 3, c: 1 } as const;
type Letter = keyof typeof DAYS;
const savedAt = (letter: Letter) => new Date(NOW - DAYS[letter] * DAY).toISOString();
const idOf = (letter: Letter) =>
  `${String(NOW - DAYS[letter] * DAY).padStart(15, '0')}-${letter.repeat(32)}`;
const summary = (letter: Letter): SnapshotSummary => ({
  snapshotId: idOf(letter),
  savedAt: savedAt(letter),
  expiresAt: new Date(NOW + 80 * DAY).toISOString(),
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
  collectedAt: savedAt('a'),
  ...extra,
});
const view = (letter: Letter): SnapshotView => ({
  snapshotId: idOf(letter),
  release: { kind: 'version', id: '42', title: 'Payments 4.2', status: 'Unreleased' },
  savedAt: savedAt(letter),
  expiresAt: summary(letter).expiresAt,
  coverage: {
    pagesRetrieved: 1,
    issuesSaved: 1,
    hasMore: false,
    firstCollectedAt: savedAt(letter),
    lastCollectedAt: savedAt(letter),
  },
  issues: [issue('1')],
  hiddenCount: 0,
});
const pair = (extra: Partial<SnapshotPairComparison> = {}): SnapshotPairComparison => ({
  before: { snapshotId: idOf('a'), savedAt: savedAt('a'), partial: false },
  after: { snapshotId: idOf('c'), savedAt: savedAt('c'), partial: false },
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
const listed = (...letters: Letter[]) =>
  ok({
    state: 'available',
    snapshots: letters.map(summary),
    unreadable: [],
    expiredCount: 0,
    moreStored: false,
  });

/** Lists the given snapshots and opens the first one. */
async function openFirst(...letters: Letter[]) {
  vi.mocked(invoke).mockResolvedValueOnce(listed(...letters));
  await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
  vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'available', snapshot: view(letters[0]!) }));
  await userEvent.click((await screen.findAllByRole('button', { name: 'View' }))[0]!);
  await screen.findByRole('region', { name: 'Saved snapshot details' });
}

const picker = () => screen.getByRole('combobox', { name: /Compare with another snapshot/ });

async function pick(letter: Letter, response: unknown) {
  vi.mocked(invoke).mockResolvedValueOnce(response);
  await userEvent.selectOptions(picker(), idOf(letter));
}

const region = () => screen.findByRole('region', { name: 'Snapshot to snapshot comparison' });
const renderPanel = (key = 'version:42', rel = release) =>
  render(<ReleaseSnapshots key={key} release={rel} now={() => NOW} />);

describe('snapshot-to-snapshot comparison panel', () => {
  it('offers only the other loaded snapshots, by save time, and makes no request until one is chosen', async () => {
    renderPanel();
    await openFirst('a', 'b', 'c');
    const options = within(picker())
      .getAllByRole('option')
      .map((option) => [option.getAttribute('value'), option.textContent]);
    expect(options[0]).toEqual(['', 'Choose a saved snapshot']);
    expect(options.slice(1).map(([value]) => value)).toEqual([idOf('b'), idOf('c')]);
    expect(options[1]![1]).toMatch(/^Saved .+ \(3 days ago\)$/);
    expect(options.map(([value]) => value)).not.toContain(idOf('a'));
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it('explains that another snapshot is needed when only one is saved', async () => {
    renderPanel();
    await openFirst('a');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByText('Save another snapshot to compare.')).toBeTruthy();
  });

  it('sends the release and both IDs, and labels both timestamps with "neither is current"', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick('c', ok({ state: 'available', comparison: pair() }));
    expect(invoke).toHaveBeenLastCalledWith('compareSnapshots', {
      release,
      snapshotId: idOf('a'),
      otherSnapshotId: idOf('c'),
    });
    const text = (await region()).textContent ?? '';
    expect(text).toMatch(
      /Snapshot saved .+ \(5 days ago\) compared with snapshot saved .+ \(1 day ago\)\. Neither is current Jira data\./,
    );
    expect(text).toContain('0 added · 0 no longer in this release · 0 changed · 1 unchanged');
    expect(text).toContain('No differences between the two snapshots.');
    expect(text).not.toContain('collected now');
  });

  it('labels a partial later snapshot, suppresses removals, and never claims no differences', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick(
      'c',
      ok({
        state: 'available',
        comparison: pair({
          after: { ...pair().after, partial: true },
          removedSuppressed: true,
          notFoundInLoadedCount: 2,
          unchangedCount: 0,
        }),
      }),
    );
    const panel = await region();
    expect(within(panel).getByRole('alert').textContent).toBe(
      'Partial: the later snapshot holds only part of the release. Issues no longer in this release are not reported. 2 issues from the earlier snapshot are not in the later one.',
    );
    expect(panel.textContent).toContain(
      'No longer in this release: not reported, because the later snapshot holds only part of the release.',
    );
    expect(panel.textContent).not.toContain('No differences');
  });

  it('notes a partial earlier snapshot and a hidden count, without claiming no differences', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick(
      'c',
      ok({
        state: 'available',
        comparison: pair({ before: { ...pair().before, partial: true }, hiddenCount: 1 }),
      }),
    );
    const text = (await region()).textContent ?? '';
    expect(text).toContain('The earlier snapshot was partial');
    expect(text).toContain(
      "1 saved issue can't be compared because it is no longer visible to you.",
    );
    expect(text).not.toContain('No differences');
  });

  it('shows added, removed and changed with earlier and later columns', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick(
      'c',
      ok({
        state: 'available',
        comparison: pair({
          added: [issue('4', { summary: 'New work' })],
          removed: [issue('3', { summary: 'Moved out' })],
          changed: [
            {
              issue: issue('2'),
              changes: [{ field: 'labels', before: 'No labels', after: 'release-blocker' }],
            },
          ],
          unchangedCount: 0,
          blockers: { newKeys: ['PAY-2'], clearedKeys: [], unchangedKeys: [], leftReleaseKeys: [] },
        }),
      }),
    );
    const panel = await region();
    expect(panel.textContent).toContain('Added between the snapshots');
    expect(panel.textContent).toContain('PAY-4 — New work (To Do)');
    expect(panel.textContent).toContain('PAY-3 — Moved out (in the earlier snapshot)');
    expect(panel.textContent).toContain('New blockers: PAY-2');
    expect(
      within(panel)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Issue', 'Field', 'Earlier snapshot', 'Later snapshot']);
    expect(
      within(panel)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['PAY-2', 'Labels', 'No labels', 'release-blocker']);
  });

  it.each([
    [
      { state: 'not-found', side: 'earlier' },
      'Comparison unavailable: the earlier snapshot no longer exists or has expired.',
    ],
    [
      { state: 'unreadable', side: 'later' },
      "Comparison unavailable: the later snapshot can't be displayed",
    ],
    [{ state: 'storage-unavailable' }, 'Comparison unavailable: storage could not be read.'],
    [{ state: 'rate-limited' }, 'Comparison unavailable: the storage rate limit was reached.'],
  ])('explains a result of %j instead of showing anything empty', async (result, message) => {
    renderPanel();
    await openFirst('a', 'c');
    await pick('c', ok(result));
    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(screen.queryByRole('region', { name: 'Snapshot to snapshot comparison' })).toBeNull();
  });

  it('reports a request-level failure explicitly with no comparison', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick('c', {
      ok: false,
      error: {
        code: 'UPSTREAM_ERROR',
        message: 'Jira could not confirm which saved issues you can still see. Try again.',
      },
    });
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Comparison unavailable: Jira could not confirm which saved issues you can still see. Try again.',
    );
    expect(screen.queryByRole('region', { name: 'Snapshot to snapshot comparison' })).toBeNull();
  });

  it('renders compared text containing HTML as literal text', async () => {
    renderPanel();
    await openFirst('a', 'c');
    const html = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    await pick(
      'c',
      ok({
        state: 'available',
        comparison: pair({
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
    renderPanel();
    await openFirst('a', 'b', 'c');
    let finish: (value: unknown) => void = () => undefined;
    vi.mocked(invoke).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.selectOptions(picker(), idOf('c'));
    expect(screen.getByRole('status').textContent).toBe('Comparing the two snapshots…');

    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'available', snapshot: view('b') }));
    await userEvent.click(screen.getAllByRole('button', { name: 'View' })[1]!);
    await screen.findByRole('combobox', { name: /Compare with another snapshot/ });
    finish(ok({ state: 'available', comparison: pair({ unchangedCount: 7 }) }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('region', { name: 'Snapshot to snapshot comparison' })).toBeNull();
    expect(document.body.textContent).not.toContain('7 unchanged');
    expect((picker() as HTMLSelectElement).value).toBe('');
  });

  it('drops a pending comparison when the release changes (keyed panel)', async () => {
    const { rerender } = renderPanel();
    await openFirst('a', 'c');
    let finish: (value: unknown) => void = () => undefined;
    vi.mocked(invoke).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await userEvent.selectOptions(picker(), idOf('c'));
    rerender(
      <ReleaseSnapshots key="version:43" release={{ kind: 'version', id: '43' }} now={() => NOW} />,
    );
    finish(ok({ state: 'available', comparison: pair({ unchangedCount: 7 }) }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole('region', { name: 'Snapshot to snapshot comparison' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show saved snapshots' })).toBeTruthy();
  });

  it('replaces a snapshot-to-snapshot result with a current comparison, and clears both on close', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick('c', ok({ state: 'available', comparison: pair() }));
    await region();
    vi.mocked(invoke).mockResolvedValueOnce(ok({ state: 'not-found' }));
    await userEvent.click(screen.getByRole('button', { name: 'Compare with current' }));
    await screen.findByRole('alert');
    expect(screen.queryByRole('region', { name: 'Snapshot to snapshot comparison' })).toBeNull();
    expect((picker() as HTMLSelectElement).value).toBe('');
    await userEvent.click(screen.getByRole('button', { name: 'Close snapshot' }));
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows linked-blocker differences between two saved snapshots cleanly', async () => {
    renderPanel();
    await openFirst('a', 'c');
    await pick(
      'c',
      ok({
        state: 'available',
        comparison: pair({
          linkedBlockers: {
            added: [],
            cleared: [
              {
                pairId: '113:114',
                issueKey: 'PAY-113',
                blockerIssueKey: 'PAY-114',
                label: 'PAY-114 blocks PAY-113',
              },
            ],
            unchanged: [],
            leftRelease: [],
            notEvaluated: [],
            unavailableEvidence: [],
          },
        }),
      }),
    );
    const panel = await region();
    expect(panel.textContent).toContain('Linked blocker check change');
    expect(panel.textContent).toContain('No longer linked blockers: PAY-114 blocks PAY-113');
    expect(panel.textContent).not.toContain('No differences');
  });
});
