import { describe, expect, it } from 'vitest';
import { evaluateOpenBlockers } from '../../src/shared/risk/openBlockers';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { normalizeJiraIssue } from '../../src/backend/collectors/jira.normalization';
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
