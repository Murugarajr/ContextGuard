import { describe, expect, it } from 'vitest';
import { compareSnapshot, fieldChanges } from '../../src/shared/snapshot/compareSnapshot';
import type { SnapshotIssue } from '../../src/shared/types/snapshot';

const issue = (id: string, extra: Partial<SnapshotIssue> = {}): SnapshotIssue => ({
  id,
  key: `PAY-${id}`,
  summary: `Summary ${id}`,
  status: 'To Do',
  statusCategory: 'new',
  type: 'Task',
  labels: { state: 'available', value: [] },
  resolution: { state: 'available', value: null },
  url: `/browse/PAY-${id}`,
  collectedAt: '2026-11-12T12:00:00.000Z',
  ...extra,
});
const blocker = (id: string, extra: Partial<SnapshotIssue> = {}) =>
  issue(id, { labels: { state: 'available', value: ['release-blocker'] }, ...extra });
const resolved = { state: 'available', value: { id: '10000', name: 'Done' } } as const;
const none = new Set<string>();

const compare = (
  saved: SnapshotIssue[],
  current: SnapshotIssue[],
  options: { partial?: boolean; visible?: string[] } = {},
) =>
  compareSnapshot({
    saved,
    current,
    currentPartial: options.partial ?? false,
    visibleMissingIds: options.visible ? new Set(options.visible) : none,
  });

describe('snapshot field changes', () => {
  it('reports no change for an identical issue, and ignores label order and duplicates', () => {
    expect(fieldChanges(issue('1'), issue('1'))).toEqual([]);
    const a = issue('1', { labels: { state: 'available', value: ['b', 'a'] } });
    const b = issue('1', { labels: { state: 'available', value: ['a', 'b', 'a'] } });
    expect(fieldChanges(a, b)).toEqual([]);
  });

  it('reports each compared field with before and after display text', () => {
    const before = issue('1');
    const after = issue('1', {
      key: 'OPS-7',
      summary: 'New summary',
      status: 'Done',
      statusCategory: 'done',
      resolution: resolved,
      labels: { state: 'available', value: ['release-blocker'] },
    });
    expect(fieldChanges(before, after)).toEqual([
      { field: 'key', before: 'PAY-1', after: 'OPS-7' },
      { field: 'summary', before: 'Summary 1', after: 'New summary' },
      { field: 'status', before: 'To Do', after: 'Done' },
      { field: 'statusCategory', before: 'new', after: 'done' },
      { field: 'resolution', before: 'Unresolved', after: 'Done' },
      { field: 'labels', before: 'No labels', after: 'release-blocker' },
    ]);
  });

  it('treats a resolution cleared, and a field becoming unavailable, as changes', () => {
    expect(fieldChanges(issue('1', { resolution: resolved }), issue('1'))).toEqual([
      { field: 'resolution', before: 'Done', after: 'Unresolved' },
    ]);
    expect(
      fieldChanges(issue('1'), issue('1', { labels: { state: 'unavailable', reason: 'missing' } })),
    ).toEqual([{ field: 'labels', before: 'No labels', after: 'Unavailable (missing)' }]);
  });

  it('compares resolutions by ID, not by display name', () => {
    const renamed = { state: 'available', value: { id: '10000', name: 'Completed' } } as const;
    expect(
      fieldChanges(issue('1', { resolution: resolved }), issue('1', { resolution: renamed })),
    ).toEqual([]);
  });

  it('ignores fields outside the compared set', () => {
    expect(
      fieldChanges(
        issue('1'),
        issue('1', { type: 'Bug', collectedAt: '2027-01-01T00:00:00.000Z' }),
      ),
    ).toEqual([]);
  });
});

describe('snapshot comparison', () => {
  it('returns an empty, complete comparison when both sides are empty', () => {
    expect(compare([], [])).toEqual({
      added: [],
      removed: [],
      removedSuppressed: false,
      notFoundInLoadedCount: 0,
      changed: [],
      unchangedCount: 0,
      hiddenCount: 0,
      blockers: { newKeys: [], clearedKeys: [], unchangedKeys: [], leftReleaseKeys: [] },
    });
  });

  it('matches issues by ID and separates added, removed, changed and unchanged', () => {
    const result = compare(
      [issue('1'), issue('2'), issue('3')],
      [issue('1'), issue('2', { status: 'Done' }), issue('4')],
      { visible: ['3'] },
    );
    expect(result.added.map((i) => i.id)).toEqual(['4']);
    expect(result.removed.map((i) => i.id)).toEqual(['3']);
    expect(result.changed).toEqual([
      {
        issue: issue('2', { status: 'Done' }),
        changes: [{ field: 'status', before: 'To Do', after: 'Done' }],
      },
    ]);
    expect(result.unchangedCount).toBe(1);
    expect(result.hiddenCount).toBe(0);
  });

  it('keeps an issue whose key changed as the same issue, reporting the key change', () => {
    const result = compare([issue('1')], [issue('1', { key: 'OPS-1' })]);
    expect(result.added).toEqual([]);
    expect(result.removed).toEqual([]);
    expect(result.changed[0]!.changes).toEqual([{ field: 'key', before: 'PAY-1', after: 'OPS-1' }]);
  });

  it('counts a missing saved issue as hidden, with no content, unless Jira confirmed it is visible', () => {
    const hidden = issue('2', { summary: 'SENTINELHIDDENSUMMARY' });
    const result = compare([issue('1'), hidden], [issue('1')]);
    expect(result.hiddenCount).toBe(1);
    expect(result.removed).toEqual([]);
    const text = JSON.stringify(result);
    expect(text).not.toContain('SENTINELHIDDENSUMMARY');
    expect(text).not.toContain('PAY-2');
  });

  it('never lets a hidden saved blocker appear in the blocker change', () => {
    const result = compare([blocker('1', { key: 'SENTINELKEY-1' })], []);
    expect(result.hiddenCount).toBe(1);
    expect(result.blockers).toEqual({
      newKeys: [],
      clearedKeys: [],
      unchangedKeys: [],
      leftReleaseKeys: [],
    });
    expect(JSON.stringify(result)).not.toContain('SENTINELKEY');
  });

  it('suppresses "no longer in this release" when current coverage is partial, counting instead', () => {
    const result = compare([issue('1'), blocker('2'), issue('3')], [issue('1'), issue('4')], {
      partial: true,
      visible: ['2'],
    });
    expect(result.removedSuppressed).toBe(true);
    expect(result.removed).toEqual([]);
    expect(result.notFoundInLoadedCount).toBe(1);
    expect(result.hiddenCount).toBe(1);
    expect(result.added.map((i) => i.id)).toEqual(['4']);
    expect(result.blockers.leftReleaseKeys).toEqual([]);
    expect(result.blockers.clearedKeys).toEqual([]);
  });

  it('reports removed issues when coverage is complete', () => {
    const result = compare([issue('1'), blocker('2')], [issue('1')], { visible: ['2'] });
    expect(result.removedSuppressed).toBe(false);
    expect(result.notFoundInLoadedCount).toBe(0);
    expect(result.removed.map((i) => i.id)).toEqual(['2']);
    expect(result.blockers.leftReleaseKeys).toEqual(['PAY-2']);
  });

  it('classifies blocker findings as new, cleared, unchanged or left the release', () => {
    const result = compare(
      [blocker('1'), blocker('2'), issue('3'), blocker('5')],
      [blocker('1'), blocker('2', { resolution: resolved }), blocker('3'), blocker('4')],
      { visible: ['5'] },
    );
    expect(result.blockers).toEqual({
      newKeys: ['PAY-3', 'PAY-4'],
      clearedKeys: ['PAY-2'],
      unchangedKeys: ['PAY-1'],
      leftReleaseKeys: ['PAY-5'],
    });
  });

  it('keeps the last observation of a duplicated ID, matching collection', () => {
    const result = compare([issue('1')], [issue('1', { status: 'Doing' }), issue('1')]);
    expect(result.changed).toEqual([]);
    expect(result.unchangedCount).toBe(1);
  });
});
