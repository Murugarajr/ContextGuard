import { describe, expect, it } from 'vitest';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import {
  buildLinkedBlockerState,
  compareLinkedBlockers,
  compareSnapshot,
  fieldChanges,
  filterVisibleLinkedBlockers,
} from '../../src/shared/snapshot/compareSnapshot';
import type { ReleaseIssue } from '../../src/shared/types/release';
import type { SnapshotIssue, SnapshotLinkedBlockerState } from '../../src/shared/types/snapshot';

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

const releaseIssueWithLinks = (
  id: string,
  links: {
    id: string;
    direction: 'inward' | 'outward';
    relationship: string;
    targetId: string;
    targetKey: string;
  }[],
  extra: Partial<ReleaseIssue> = {},
): ReleaseIssue => ({
  ...issue(id, extra),
  descriptionReferences: { state: 'unavailable', reason: 'missing' },
  evidence: {
    source: 'jira',
    type: 'jira-issue',
    objectKey: `PAY-${id}`,
    url: `/browse/PAY-${id}`,
  },
  jiraContext: {
    ...normalizeJiraContext({}, `PAY-${id}`, '2026-11-12T12:00:00.000Z'),
    links: {
      state: 'available',
      items: links.map((l) => ({
        id: l.id,
        direction: l.direction,
        type: { id: '1', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        relationship: l.relationship,
        target: { id: l.targetId, key: l.targetKey },
        basis: 'jira-issue-link',
      })),
      omitted: 0,
      reasons: [],
    },
  },
  ...extra,
});

describe('snapshot linked-blocker awareness', () => {
  it('deduplicates reciprocal blocks / is-blocked-by links and keeps external links not-evaluated', () => {
    const pay113 = releaseIssueWithLinks(
      '113',
      [
        {
          id: '1',
          direction: 'inward',
          relationship: 'is blocked by',
          targetId: '114',
          targetKey: 'PAY-114',
        },
        {
          id: '2',
          direction: 'inward',
          relationship: 'is blocked by',
          targetId: '117',
          targetKey: 'PAY-117',
        },
      ],
      { status: 'Done', statusCategory: 'done', resolution: resolved },
    );
    const pay114 = releaseIssueWithLinks('114', [
      {
        id: '1',
        direction: 'outward',
        relationship: 'blocks',
        targetId: '113',
        targetKey: 'PAY-113',
      },
    ]);

    const state = buildLinkedBlockerState([pay113, pay114]);
    expect(state.linkEvidence).toBe('available');
    expect(state.findings).toEqual([
      {
        id: '113:114',
        issueId: '113',
        issueKey: 'PAY-113',
        blockerIssueId: '114',
        blockerIssueKey: 'PAY-114',
        blockerStatus: 'To Do',
        relationship: 'blocks',
      },
    ]);
    expect(state.notEvaluated).toEqual([
      {
        issueId: '113',
        issueKey: 'PAY-113',
        targetIssueId: '117',
        targetIssueKey: 'PAY-117',
        scope: 'PAY-113 -> PAY-117',
        reason: 'Linked blocker PAY-117 is outside the collected release context.',
      },
    ]);
  });

  it('tracks added, cleared, unchanged, and left-release linked blockers and ignores no-change runs', () => {
    const pay101 = releaseIssueWithLinks('101', [
      {
        id: '1',
        direction: 'inward',
        relationship: 'is blocked by',
        targetId: '102',
        targetKey: 'PAY-102',
      },
    ]);
    const pay102 = releaseIssueWithLinks('102', []);
    const pay103 = releaseIssueWithLinks('103', [
      {
        id: '2',
        direction: 'inward',
        relationship: 'is blocked by',
        targetId: '104',
        targetKey: 'PAY-104',
      },
    ]);
    const pay104 = releaseIssueWithLinks('104', []);
    const pay105 = releaseIssueWithLinks('105', [
      {
        id: '3',
        direction: 'inward',
        relationship: 'is blocked by',
        targetId: '102',
        targetKey: 'PAY-102',
      },
    ]);

    const before = buildLinkedBlockerState([pay101, pay102, pay103, pay104, pay105]);
    const after = buildLinkedBlockerState([
      pay101,
      pay102,
      releaseIssueWithLinks('103', []),
      releaseIssueWithLinks('104', [], { status: 'Done', resolution: resolved }),
      releaseIssueWithLinks('106', [
        {
          id: '4',
          direction: 'inward',
          relationship: 'is blocked by',
          targetId: '102',
          targetKey: 'PAY-102',
        },
      ]),
    ]);

    const diff = compareSnapshot({
      saved: [issue('101'), issue('102'), issue('103'), issue('104'), issue('105')],
      current: [issue('101'), issue('102'), issue('103'), issue('104'), issue('106')],
      currentPartial: false,
      visibleMissingIds: new Set(['105']),
      beforeLinkedBlockers: before,
      afterLinkedBlockers: after,
    });

    expect(diff.linkedBlockers).toEqual({
      added: [
        {
          pairId: '106:102',
          issueKey: 'PAY-106',
          blockerIssueKey: 'PAY-102',
          label: 'PAY-102 blocks PAY-106',
        },
      ],
      cleared: [
        {
          pairId: '103:104',
          issueKey: 'PAY-103',
          blockerIssueKey: 'PAY-104',
          label: 'PAY-104 blocks PAY-103',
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
      leftRelease: [
        {
          pairId: '105:102',
          issueKey: 'PAY-105',
          blockerIssueKey: 'PAY-102',
          label: 'PAY-102 blocks PAY-105',
        },
      ],
      notEvaluated: [],
      unavailableEvidence: [],
    });

    const unchangedDiff = compareLinkedBlockers({
      before,
      after: before,
      afterIssueIds: new Set(['101', '102', '103', '104', '105']),
      removedIds: new Set(),
      removedSuppressed: false,
    });
    expect(unchangedDiff.added).toEqual([]);
    expect(unchangedDiff.cleared).toEqual([]);
    expect(unchangedDiff.leftRelease).toEqual([]);
    expect(unchangedDiff.unchanged).toHaveLength(3);
  });

  it('refuses to infer linked-blocker changes from unavailable evidence and keeps moved-out blockers not-evaluated', () => {
    const legacyBefore: SnapshotLinkedBlockerState = {
      linkEvidence: 'unavailable',
      findings: [],
      notEvaluated: [],
    };
    const pay113 = releaseIssueWithLinks('113', [
      {
        id: '1',
        direction: 'inward',
        relationship: 'is blocked by',
        targetId: '114',
        targetKey: 'PAY-114',
      },
    ]);
    const pay114 = releaseIssueWithLinks('114', []);
    const afterConfirmed = buildLinkedBlockerState([pay113, pay114]);

    const legacyDiff = compareLinkedBlockers({
      before: legacyBefore,
      after: afterConfirmed,
      afterIssueIds: new Set(['113', '114']),
      removedIds: new Set(),
      removedSuppressed: false,
    });
    expect(legacyDiff.added).toEqual([]);
    expect(legacyDiff.cleared).toEqual([]);
    expect(legacyDiff.unavailableEvidence).toEqual([
      'Saved snapshot does not contain linked-blocker evidence; linked-blocker changes cannot be confirmed against it.',
    ]);

    // When PAY-114 moves outside the release, PAY-113 -> PAY-114 becomes not-evaluated, not "cleared".
    const movedOutsideAfter = buildLinkedBlockerState([pay113]);
    const movedDiff = compareLinkedBlockers({
      before: afterConfirmed,
      after: movedOutsideAfter,
      afterIssueIds: new Set(['113']),
      removedIds: new Set(['114']),
      removedSuppressed: false,
    });
    expect(movedDiff.cleared).toEqual([]);
    expect(movedDiff.notEvaluated).toEqual([
      {
        issueId: '113',
        issueKey: 'PAY-113',
        targetIssueId: '114',
        targetIssueKey: 'PAY-114',
        scope: 'PAY-113 -> PAY-114',
        reason: 'Linked blocker PAY-114 is outside the collected release context.',
      },
    ]);
  });

  it('filters hidden issues and hidden targets out of linked-blocker states', () => {
    const state = buildLinkedBlockerState([
      releaseIssueWithLinks('101', [
        {
          id: '1',
          direction: 'inward',
          relationship: 'is blocked by',
          targetId: '102',
          targetKey: 'PAY-102',
        },
        {
          id: '2',
          direction: 'inward',
          relationship: 'is blocked by',
          targetId: '103',
          targetKey: 'PAY-103',
        },
      ]),
      releaseIssueWithLinks('102', []),
    ]);
    const filtered = filterVisibleLinkedBlockers(state, new Set(['101']), new Set(['102', '103']));
    expect(filtered.findings).toEqual([]);
    expect(filtered.notEvaluated).toEqual([]);
  });
});
