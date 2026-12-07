import { describe, expect, it } from 'vitest';
import { compareSnapshot } from '../../src/shared/snapshot/compareSnapshot';
import { evaluateSnapshotCommitmentDrift } from '../../src/shared/drift/snapshotDrift';
import type { SnapshotIssue } from '../../src/shared/types/snapshot';

const at = '2026-12-07T10:00:00.000Z';

function snapIssue(overrides: Partial<SnapshotIssue> = {}): SnapshotIssue {
  return {
    id: '101',
    key: 'PAY-1',
    summary: 'Implement instant refund flow',
    status: 'Done',
    statusCategory: 'done',
    type: 'Task',
    labels: { state: 'available', value: [] },
    resolution: { state: 'available', value: null },
    url: '/browse/PAY-1',
    collectedAt: at,
    ...overrides,
  };
}

describe('evaluateSnapshotCommitmentDrift', () => {
  it('reports zero drift items when compared snapshots match and coverage is complete', () => {
    const issue = snapIssue();
    const diff = compareSnapshot({
      saved: [issue],
      current: [issue],
      currentPartial: false,
      visibleMissingIds: new Set(),
    });
    const drift = evaluateSnapshotCommitmentDrift(diff);
    expect(drift.items).toEqual([]);
    expect(drift.scoreImpact).toBe(0);
    expect(drift.notEvaluatedItems).toEqual([]);
    expect(drift.evaluatedCount).toBe(1);
  });

  it('detects Done status regression, summary change on Done/In Progress work, and new blockers', () => {
    const savedDone = snapIssue({
      id: '101',
      key: 'PAY-1',
      status: 'Done',
      statusCategory: 'done',
    });
    const savedActive = snapIssue({
      id: '102',
      key: 'PAY-2',
      summary: 'Old async queue contract',
      status: 'In Progress',
      statusCategory: 'indeterminate',
    });

    const afterDone = snapIssue({
      id: '101',
      key: 'PAY-1',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      labels: { state: 'available', value: ['release-blocker'] },
    });
    const afterActive = snapIssue({
      id: '102',
      key: 'PAY-2',
      summary: 'Updated synchronous checkout contract',
      status: 'In Progress',
      statusCategory: 'indeterminate',
    });

    const diff = compareSnapshot({
      saved: [savedDone, savedActive],
      current: [afterDone, afterActive],
      currentPartial: false,
      visibleMissingIds: new Set(),
      beforeLinkedBlockers: { linkEvidence: 'available', findings: [], notEvaluated: [] },
      afterLinkedBlockers: {
        linkEvidence: 'available',
        findings: [
          {
            id: '101:102',
            issueId: '101',
            issueKey: 'PAY-1',
            blockerIssueId: '102',
            blockerIssueKey: 'PAY-2',
            blockerStatus: 'In Progress',
            relationship: 'is blocked by',
          },
        ],
        notEvaluated: [],
      },
    });

    const drift = evaluateSnapshotCommitmentDrift(diff);
    expect(drift.scoreImpact).toBe(0);
    expect(drift.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'done-regression',
          severity: 'high',
          issueKey: 'PAY-1',
        }),
        expect.objectContaining({
          kind: 'summary-changed',
          severity: 'medium',
          issueKey: 'PAY-2',
        }),
        expect.objectContaining({
          kind: 'blocker-introduced',
          severity: 'high',
          issueKey: 'PAY-1',
          id: 'blocker-introduced:label:PAY-1',
        }),
        expect.objectContaining({
          kind: 'blocker-introduced',
          severity: 'high',
          issueKey: 'PAY-1',
          id: 'blocker-introduced:linked:101:102',
        }),
      ]),
    );
  });

  it('ignores whitespace-only or To Do summary edits and marks unavailable/hidden evidence as not evaluated', () => {
    const todoBefore = snapIssue({
      id: '103',
      key: 'PAY-3',
      summary: 'Draft summary',
      status: 'To Do',
      statusCategory: 'new',
    });
    const todoAfter = snapIssue({
      id: '103',
      key: 'PAY-3',
      summary: 'Revised draft summary',
      status: 'To Do',
      statusCategory: 'new',
    });
    const hiddenBefore = snapIssue({ id: '104', key: 'PAY-4' });

    const diff = compareSnapshot({
      saved: [todoBefore, hiddenBefore],
      current: [todoAfter],
      currentPartial: true,
      visibleMissingIds: new Set(),
    });
    const drift = evaluateSnapshotCommitmentDrift(diff);
    expect(drift.items).toEqual([]);
    expect(drift.notEvaluatedItems).toEqual(
      expect.arrayContaining([
        expect.stringContaining('1 saved issue(s) could not be evaluated'),
        expect.stringContaining('Removed-issue commitment checks were withheld'),
      ]),
    );
  });
});
