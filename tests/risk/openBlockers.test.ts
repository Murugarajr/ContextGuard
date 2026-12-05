import { describe, expect, it } from 'vitest';
import {
  evaluateOpenBlockers,
  evaluateOpenBlockersDetailed,
} from '../../src/shared/risk/openBlockers';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { normalizeJiraIssue } from '../../src/backend/collectors/jira.normalization';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import { blockerIssue } from '../fixtures/releaseContext';
import { issue as rawIssue } from '../fixtures/jira';

describe('unresolved release blocker rule', () => {
  it('emits a critical, traceable finding with an explanation and concrete action', () => {
    const report = evaluateOpenBlockers([blockerIssue]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.findings).toEqual([
      expect.objectContaining({
        id: 'unresolved-release-blocker:101',
        ruleId: 'unresolved-release-blocker',
        issueId: '101',
        issueKey: 'PAY-1',
        severity: 'critical',
        evidence: blockerIssue.evidence,
        collectedAt: blockerIssue.collectedAt,
        explanation: expect.stringContaining('explicitly null Jira resolution'),
        recommendedAction: expect.stringContaining('Investigate and resolve PAY-1'),
      }),
    ]);
    expect(report.evaluations[0]?.outcome).toBe('match');
    expect(report).not.toHaveProperty('score');
    expect(report).not.toHaveProperty('verdict');
  });

  it.each(
    [[], ['payments'], ['Release-Blocker'], ['release-blocker-extra'], [' release-blocker']].map(
      (labels) => ({ labels }),
    ),
  )('does not match known labels $labels, even with unavailable resolution', ({ labels }) => {
    const report = evaluateOpenBlockers([
      {
        ...blockerIssue,
        labels: { state: 'available', value: labels },
        resolution: { state: 'unavailable', reason: 'missing' },
      },
    ]);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.evaluations[0]?.outcome).toBe('no-match');
  });

  it('does not match a known non-null resolution, regardless of status display name', () => {
    const report = evaluateOpenBlockers([
      {
        ...blockerIssue,
        status: 'To Do',
        resolution: { state: 'available', value: { id: '1', name: 'Fixed' } },
      },
    ]);
    expect(report.findings).toEqual([]);
    expect(report.evaluations[0]?.outcome).toBe('no-match');
    expect(
      evaluateOpenBlockers([{ ...blockerIssue, status: 'Done', statusCategory: 'done' }]).findings,
    ).toHaveLength(1);
  });

  it.each([
    ['labels', undefined, 'Labels'],
    ['labels', { state: 'unavailable', reason: 'missing' }, 'Labels'],
    ['labels', { state: 'unavailable', reason: 'malformed' }, 'Labels'],
    ['labels', { state: 'available', value: null }, 'Labels'],
    ['labels', { state: 'available', value: ['release-blocker', 2] }, 'Labels'],
    ['labels', { state: 'available', value: ['release-blocker', ''] }, 'Labels'],
    ['resolution', undefined, 'Resolution'],
    ['resolution', { state: 'unavailable', reason: 'missing' }, 'Resolution'],
    ['resolution', { state: 'unavailable', reason: 'malformed' }, 'Resolution'],
    ['resolution', { state: 'available' }, 'Resolution'],
    ['resolution', { state: 'available', value: {} }, 'Resolution'],
    ['resolution', { state: 'available', value: false }, 'Resolution'],
    ['resolution', { state: 'available', value: { id: '1', name: '' } }, 'Resolution'],
    ['resolution', { state: 'available', value: { id: 'bad', name: 'Fixed' } }, 'Resolution'],
    ['evidence', undefined, 'evidence link'],
    ['evidence', { ...blockerIssue.evidence, objectKey: 'PAY-2' }, 'evidence link'],
    ['evidence', { ...blockerIssue.evidence, source: 'other' }, 'evidence link'],
    [
      'evidence',
      { ...blockerIssue.evidence, url: 'https://other.example/browse/PAY-1' },
      'evidence link',
    ],
    ['evidence', { ...blockerIssue.evidence, url: '/browse/PAY-2' }, 'evidence link'],
    ['collectedAt', undefined, 'Collection time'],
    ['collectedAt', 'not a date', 'Collection time'],
    ['collectedAt', '2026-02-30T12:00:00Z', 'Collection time'],
    ['id', '', 'identity'],
    ['key', '', 'identity'],
    ['key', '\ud800', 'evidence link'],
  ])('does not evaluate invalid required evidence: %s = %j', (field, value, reason) => {
    const malformed = { ...blockerIssue, [field]: value } as unknown as ReleaseIssue;
    const report = evaluateOpenBlockers([malformed]);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(0);
    expect(report.notEvaluatedCount).toBe(1);
    expect(report.evaluations[0]).toMatchObject({
      outcome: 'not-evaluated',
      reason: expect.stringContaining(reason),
    });
  });

  it('deduplicates by rule and issue, using the latest retrieved observation', () => {
    const resolved: ReleaseIssue = {
      ...blockerIssue,
      resolution: { state: 'available', value: { id: '1', name: 'Fixed' } },
    };
    const missing: ReleaseIssue = {
      ...blockerIssue,
      labels: { state: 'unavailable', reason: 'missing' },
    };
    expect(evaluateOpenBlockers([blockerIssue, blockerIssue]).findings).toHaveLength(1);
    expect(evaluateOpenBlockers([blockerIssue, resolved]).findings).toHaveLength(0);
    expect(evaluateOpenBlockers([blockerIssue, missing]).notEvaluatedCount).toBe(1);
    const report = evaluateOpenBlockers([
      resolved,
      blockerIssue,
      {
        ...blockerIssue,
        id: '102',
        key: 'PAY-2',
        evidence: { ...blockerIssue.evidence, objectKey: 'PAY-2', url: '/browse/PAY-2' },
      },
    ]);
    expect(report.findings.map((finding) => finding.id)).toEqual([
      'unresolved-release-blocker:101',
      'unresolved-release-blocker:102',
    ]);
    expect(evaluateOpenBlockers([])).toEqual({
      evaluations: [],
      findings: [],
      evaluatedCount: 0,
      notEvaluatedCount: 0,
    });
  });

  it('uses normalized Jira knowledge states and does not mutate context', () => {
    const normalize = (fields: Record<string, unknown>) =>
      normalizeJiraIssue(
        { ...rawIssue, fields: { ...rawIssue.fields, ...fields } },
        blockerIssue.collectedAt,
      );
    const input = [
      normalize({ labels: ['release-blocker'], resolution: null }),
      normalize({ labels: [], resolution: null }),
    ];
    // Separate ids are required to represent two different issues.
    input[1] = { ...input[1]!, id: '102', key: 'PAY-2' };
    const before = structuredClone(input);
    expect(evaluateOpenBlockers(input).findings).toHaveLength(1);
    expect(input).toEqual(before);
    expect(
      evaluateOpenBlockers([normalize({ labels: ['release-blocker'] })]).notEvaluatedCount,
    ).toBe(1);
    expect(
      evaluateOpenBlockers([normalize({ labels: ['release-blocker'], resolution: {} })])
        .notEvaluatedCount,
    ).toBe(1);
  });
});

const blocksType = { id: '100', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };
const relatesType = { id: '101', name: 'Relates', inward: 'relates to', outward: 'relates to' };

function linkedIssue(
  id: string,
  key: string,
  links: unknown[],
  overrides: Partial<ReleaseIssue> = {},
): ReleaseIssue {
  const url = `/browse/${key}`;
  return {
    ...blockerIssue,
    id,
    key,
    url,
    labels: { state: 'available', value: [] },
    resolution: { state: 'available', value: null },
    evidence: { source: 'jira', type: 'jira-issue', objectKey: key, url },
    jiraContext: normalizeJiraContext({ issuelinks: links }, key, blockerIssue.collectedAt),
    ...overrides,
  };
}

describe('linked release blocker branch', () => {
  it('detects an unresolved linked blocker via inward "is blocked by" link inside the release', () => {
    const pay1 = linkedIssue('101', 'PAY-1', [
      { id: '1', type: blocksType, inwardIssue: { id: '102', key: 'PAY-2' } },
    ]);
    const pay2 = linkedIssue('102', 'PAY-2', [], { status: 'In Progress' });

    const detailed = evaluateOpenBlockersDetailed([pay1, pay2]);
    expect(detailed.linkedFindings).toEqual([
      expect.objectContaining({
        id: 'unresolved-linked-blocker:101:102',
        ruleId: 'unresolved-release-blocker',
        matchKind: 'linked-issue',
        issueId: '101',
        issueKey: 'PAY-1',
        blockerIssueId: '102',
        blockerIssueKey: 'PAY-2',
        severity: 'critical',
        title: 'Unresolved linked blocker: PAY-2 blocks PAY-1',
        evidence: pay2.evidence,
      }),
    ]);
    expect(detailed.linkedEvaluatedCount).toBe(1);
    expect(detailed.linkedNotEvaluatedCount).toBe(0);
    expect(evaluateOpenBlockers([pay1, pay2]).findings).toHaveLength(1);
  });

  it('detects via outward "blocks" link and deduplicates reciprocal links on both issues', () => {
    const pay1 = linkedIssue('101', 'PAY-1', [
      { id: '1', type: blocksType, inwardIssue: { id: '102', key: 'PAY-2' } },
    ]);
    const pay2 = linkedIssue('102', 'PAY-2', [
      { id: '2', type: blocksType, outwardIssue: { id: '101', key: 'PAY-1' } },
    ]);

    const detailed = evaluateOpenBlockersDetailed([pay1, pay2]);
    expect(detailed.linkedFindings).toHaveLength(1);
    expect(detailed.linkedFindings[0]?.id).toBe('unresolved-linked-blocker:101:102');
  });

  it('does not match resolved linked targets or non-blocking link types', () => {
    const pay1 = linkedIssue('101', 'PAY-1', [
      { id: '1', type: blocksType, inwardIssue: { id: '102', key: 'PAY-2' } },
      { id: '2', type: relatesType, inwardIssue: { id: '103', key: 'PAY-3' } },
    ]);
    const pay2 = linkedIssue('102', 'PAY-2', [], {
      resolution: { state: 'available', value: { id: '1', name: 'Done' } },
    });
    const pay3 = linkedIssue('103', 'PAY-3', []);

    const detailed = evaluateOpenBlockersDetailed([pay1, pay2, pay3]);
    expect(detailed.linkedFindings).toEqual([]);
    expect(detailed.linkedEvaluatedCount).toBe(1);
    expect(detailed.linkedNotEvaluatedCount).toBe(0);
  });

  it('marks external linked blockers or targets with unavailable status/resolution as not-evaluated', () => {
    const pay1 = linkedIssue('101', 'PAY-1', [
      { id: '1', type: blocksType, inwardIssue: { id: '999', key: 'EXT-1' } },
      { id: '2', type: blocksType, inwardIssue: { id: '102', key: 'PAY-2' } },
      { id: '3', type: blocksType, inwardIssue: { id: '103', key: 'PAY-3' } },
    ]);
    const pay2 = linkedIssue('102', 'PAY-2', [], { status: 'Status unavailable' });
    const pay3 = linkedIssue('103', 'PAY-3', [], {
      resolution: { state: 'unavailable', reason: 'missing' },
    });

    const detailed = evaluateOpenBlockersDetailed([pay1, pay2, pay3]);
    expect(detailed.linkedFindings).toEqual([]);
    expect(detailed.linkedNotEvaluatedCount).toBe(3);
    expect(detailed.linkedEvaluations).toEqual([
      expect.objectContaining({
        targetIssueKey: 'EXT-1',
        outcome: 'not-evaluated',
        reason: expect.stringContaining('outside the collected release context'),
      }),
      expect.objectContaining({
        targetIssueKey: 'PAY-2',
        outcome: 'not-evaluated',
        reason: expect.stringContaining('status is unavailable'),
      }),
      expect.objectContaining({
        targetIssueKey: 'PAY-3',
        outcome: 'not-evaluated',
        reason: expect.stringContaining('resolution is unavailable'),
      }),
    ]);
  });

  it('marks partial or missing link evidence as not-evaluated while evaluating usable links', () => {
    const pay1 = linkedIssue('101', 'PAY-1', [
      { id: '1', type: blocksType, inwardIssue: { id: '102', key: 'PAY-2' } },
      { bad: true },
    ]);
    const pay2 = linkedIssue('102', 'PAY-2', []);
    const pay3 = {
      ...blockerIssue,
      id: '103',
      key: 'PAY-3',
      labels: { state: 'available' as const, value: [] },
      jiraContext: undefined,
    };

    const detailed = evaluateOpenBlockersDetailed([pay1, pay2, pay3]);
    expect(detailed.linkedFindings).toHaveLength(1);
    expect(detailed.linkedNotEvaluatedCount).toBe(2);
    expect(detailed.linkedEvaluations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          issueKey: 'PAY-1',
          outcome: 'not-evaluated',
          reason: expect.stringContaining('1 omitted'),
        }),
        expect.objectContaining({
          issueKey: 'PAY-3',
          outcome: 'not-evaluated',
          reason: 'Issue link evidence unavailable.',
        }),
      ]),
    );
  });
});
