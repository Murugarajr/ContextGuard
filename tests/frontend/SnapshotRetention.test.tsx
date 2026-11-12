// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { invoke } from '@forge/bridge';
import { ReleaseSnapshots } from '../../src/frontend/components/ReleaseSnapshots';
import type { SnapshotSummary, StorageExpiry } from '../../src/shared/types/snapshot';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);

const NOW = Date.parse('2026-11-12T12:00:00.000Z');
const DAY = 86_400_000;
const summary = (letter: string, storageExpiry?: StorageExpiry): SnapshotSummary => ({
  snapshotId: `${String(NOW - DAY).padStart(15, '0')}-${letter.repeat(32)}`,
  savedAt: new Date(NOW - DAY).toISOString(),
  expiresAt: new Date(NOW + 89 * DAY).toISOString(),
  issueCount: 2,
  hasMore: false,
  ...(storageExpiry ? { storageExpiry } : {}),
});

async function listRows(snapshots: SnapshotSummary[]) {
  render(<ReleaseSnapshots release={{ kind: 'version', id: '42' }} now={() => NOW} />);
  vi.mocked(invoke).mockResolvedValueOnce({
    ok: true,
    data: { state: 'available', snapshots, unreadable: [], expiredCount: 0, moreStored: false },
  });
  await userEvent.click(screen.getByRole('button', { name: 'Show saved snapshots' }));
  const list = await screen.findByRole('list', { name: 'Saved snapshot list' });
  return within(list)
    .queryAllByRole('listitem')
    .map((item) => item.textContent ?? '');
}

describe('storage expiry notes in the snapshot list', () => {
  it('notes a missing or differing storage expiry, and nothing when confirmed or unchecked', async () => {
    const rows = await listRows([
      summary('a', 'confirmed'),
      summary('b', 'missing'),
      summary('c', 'mismatch'),
      summary('d'),
    ]);
    expect(rows[0]).not.toContain('storage expiry');
    expect(rows[1]).toContain('(storage expiry not reported)');
    expect(rows[2]).toContain('(storage expiry differs)');
    expect(rows[3]).not.toContain('storage expiry');
    for (const row of rows) expect(row).toMatch(/expires .+/);
  });

  it('does not add a note to a just-saved snapshot, which is unchecked', async () => {
    expect(await listRows([])).toEqual([]);
    vi.mocked(invoke).mockResolvedValueOnce({
      ok: true,
      data: { state: 'saved', snapshot: summary('e') },
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save snapshot' }));
    const list = screen.getByRole('list', { name: 'Saved snapshot list' });
    const row = await within(list).findByRole('listitem');
    expect(row.textContent).toContain('2 issues');
    expect(row.textContent).not.toContain('storage expiry');
  });
});
