import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import { calculateConfidenceScore } from '../../src/shared/risk/scoring';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { ReleaseIssue } from '../../src/shared/types/release';
import type { RiskFinding } from '../../src/shared/types/risk';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

function makeIssue(
  id: string,
  key: string,
  fields: Record<string, unknown>,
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
    jiraContext: normalizeJiraContext(fields, key, blockerIssue.collectedAt),
    ...overrides,
  };
}

const docWithAc = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [
    {
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'text', text: 'Acceptance criteria' }],
    },
    { type: 'paragraph', content: [{ type: 'text', text }] },
  ],
});

const blocksType = { id: '100', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };

describe('Phase 3 multi-rule risk engine and scoring', () => {
  it('combines label blockers, linked blockers, and missing acceptance criteria with itemised deductions', () => {
    const pay1 = makeIssue(
      '101',
      'PAY-1',
      {
        description: null,
        issuelinks: [
          {
            id: '501',
            type: blocksType,
            inwardIssue: { id: '102', key: 'PAY-2', fields: { summary: 'Auth fix' } },
          },
        ],
      },
      { labels: { state: 'available', value: ['release-blocker'] } },
    );
    const pay2 = makeIssue('102', 'PAY-2', {
      description: docWithAc('Verify session token rotation succeeds across all active tenants.'),
      issuelinks: [],
    });

    const context = assembleReleaseContext({
      ...blockerContext,
      issues: [pay1, pay2],
      coverage: { ...blockerContext.coverage, uniqueIssuesLoaded: 2 },
    });
    const report = evaluateReleaseRisk(context);

    // 100 - 25 (label blocker PAY-1) - 25 (linked blocker PAY-2->PAY-1) - 5 (missing AC PAY-1) = 45
    expect(report.baseScore).toBe(100);
    expect(report.totalDeductions).toBe(55);
    expect(report.confidenceScore).toBe(45);
    expect(report.clamped).toBe(false);
    expect(report.deductions).toEqual([
      expect.objectContaining({ findingId: 'unresolved-release-blocker:101', amount: 25 }),
      expect.objectContaining({ findingId: 'unresolved-linked-blocker:101:102', amount: 25 }),
      expect.objectContaining({ findingId: 'missing-acceptance-criteria:101', amount: 5 }),
    ]);
    expect(report.findings).toHaveLength(3);
    expect(report.assessedAt).toBe(blockerContext.coverage.lastCollectedAt);
    expect(report.isPartialAssessment).toBe(true);
    expect(report.unavailableSources.map((s) => s.source)).toEqual([
      'confluence',
      'bitbucket',
      'teamworkGraph',
    ]);
  });

  it('clamps confidence score between 0 and 100 while preserving total deductions', () => {
    const makeCritical = (index: number): RiskFinding => ({
      id: `blocker:${index}`,
      ruleId: 'unresolved-release-blocker',
      type: 'blocker',
      severity: 'critical',
      title: `Blocker ${index}`,
      explanation: 'Blocked',
      evidence: [],
      affectedObjects: [`PAY-${index}`],
      recommendedAction: 'Resolve',
      scoreImpact: 25,
      detectedAt: blockerIssue.collectedAt,
    });
    const result = calculateConfidenceScore([
      makeCritical(1),
      makeCritical(2),
      makeCritical(3),
      makeCritical(4),
      makeCritical(5),
    ]);
    expect(result.totalDeductions).toBe(125);
    expect(result.confidenceScore).toBe(0);
    expect(result.clamped).toBe(true);
    expect(result.deductions).toHaveLength(5);

    const empty = calculateConfidenceScore([]);
    expect(empty).toEqual({
      baseScore: 100,
      totalDeductions: 0,
      confidenceScore: 100,
      clamped: false,
      deductions: [],
    });
  });

  it('discloses partial Jira coverage, unavailable sources, and not-evaluated items', () => {
    const pay1 = makeIssue('101', 'PAY-1', {
      issuelinks: [
        {
          id: '502',
          type: blocksType,
          inwardIssue: { id: '999', key: 'EXT-9' },
        },
      ],
    });
    const context = assembleReleaseContext({
      ...blockerContext,
      issues: [pay1],
      coverage: { ...blockerContext.coverage, hasMore: true, startedFromFirstPage: false },
    });
    const report = evaluateReleaseRisk(context);

    expect(report.findings).toEqual([]);
    expect(report.confidenceScore).toBe(100);
    expect(report.isPartialAssessment).toBe(true);
    expect(report.notEvaluatedItems).toEqual([
      expect.objectContaining({
        ruleId: 'unresolved-linked-blocker',
        scope: 'PAY-1 -> EXT-9',
      }),
      expect.objectContaining({
        ruleId: 'missing-acceptance-criteria',
        scope: 'PAY-1',
      }),
    ]);
    expect(report.unavailableSources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'jira', state: 'partial' }),
        expect.objectContaining({ source: 'confluence', state: 'unavailable' }),
        expect.objectContaining({ source: 'bitbucket', state: 'unavailable' }),
        expect.objectContaining({ source: 'teamworkGraph', state: 'unavailable' }),
      ]),
    );
  });

  it('marks an empty release as partial and never claims full confidence without issues', () => {
    const context = assembleReleaseContext({
      ...blockerContext,
      issues: [],
      coverage: { ...blockerContext.coverage, uniqueIssuesLoaded: 0 },
    });
    const report = evaluateReleaseRisk(context);
    expect(report.confidenceScore).toBe(100);
    expect(report.isPartialAssessment).toBe(true);
    expect(report.unavailableSources).toEqual(
      expect.arrayContaining([expect.objectContaining({ source: 'release', state: 'empty' })]),
    );
  });

  it('includes staleRequirements findings, deductions, and cap-limited not-evaluated items when Confluence is aggregated', () => {
    const at = '2026-12-05T12:00:00.000Z';
    const pay1 = makeIssue(
      '101',
      'PAY-1',
      {
        description: docWithAc('Verify refund limits and audit logging across services.'),
        issuelinks: [],
      },
      { collectedAt: at },
    );
    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt: at,
      totalReferences: 2,
      fetchedCount: 1,
      cappedCount: 1,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates: [
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          collectedAt: at,
          data: {
            title: { state: 'available', value: 'Payment Architecture' },
            version: { state: 'available', value: 3 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-07-01T10:00:00.000Z' },
            content: { state: 'available', text: 'Architecture details', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
        {
          state: 'not-collected',
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          reason: 'limit-reached',
        },
      ],
    });

    const context = assembleReleaseContext(
      {
        ...blockerContext,
        issues: [pay1],
        coverage: { ...blockerContext.coverage, firstCollectedAt: at, lastCollectedAt: at },
      },
      { confluence },
    );
    const report = evaluateReleaseRisk(context);

    expect(report.confidenceScore).toBe(95);
    expect(report.totalDeductions).toBe(5);
    expect(report.deductions).toEqual([
      expect.objectContaining({
        findingId: 'stale-requirement:229702',
        ruleId: 'stale-requirement',
        amount: 5,
      }),
    ]);
    expect(report.notEvaluatedItems).toContainEqual(
      expect.objectContaining({
        ruleId: 'stale-requirement',
        scope: 'Confluence page 229703',
        reason: expect.stringContaining('cap was reached'),
      }),
    );
    expect(report.unavailableSources).toContainEqual(
      expect.objectContaining({
        source: 'confluence',
        state: 'partial',
        message: expect.stringContaining('exceeded the cap'),
      }),
    );
  });

  it.each([
    {
      name: '4 collected of 5 attempted (1 failed/not-found) plus 2 capped',
      fetchedCount: 5,
      cappedCount: 2,
      pageStates: [
        ...['229701', '229702', '229703', '229704'].map((pageId) => ({
          state: 'collected' as const,
          pageId,
          url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
          referencedBy: [],
          collectedAt: '2026-12-07T10:00:00.000Z',
          data: {
            title: { state: 'available' as const, value: `Page ${pageId}` },
            version: { state: 'available' as const, value: 1 },
            ownerId: { state: 'available' as const, value: 'owner-1' },
            modifiedAt: { state: 'available' as const, value: '2026-12-06T10:00:00.000Z' },
            content: { state: 'available' as const, text: 'Current spec', reasons: [] },
            classification: 'unverified' as const,
          },
          labels: { state: 'not-requested' as const },
          versions: { state: 'not-requested' as const },
        })),
        {
          state: 'unavailable' as const,
          pageId: '999999999',
          url: '/wiki/pages/viewpage.action?pageId=999999999',
          referencedBy: [],
          reason: 'not-found-or-inaccessible' as const,
          attemptedAt: '2026-12-07T10:00:00.000Z',
        },
        ...['229705', '229706'].map((pageId) => ({
          state: 'not-collected' as const,
          pageId,
          url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
          referencedBy: [],
          reason: 'limit-reached' as const,
        })),
      ],
      expected:
        'Only 4 of 5 attempted Confluence pages were collected (1 failed or unavailable); 2 additional referenced pages exceeded the cap.',
    },
    {
      name: 'all 5 attempted collected plus 2 capped',
      fetchedCount: 5,
      cappedCount: 2,
      pageStates: [
        ...['229701', '229702', '229703', '229704', '229705'].map((pageId) => ({
          state: 'collected' as const,
          pageId,
          url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
          referencedBy: [],
          collectedAt: '2026-12-07T10:00:00.000Z',
          data: {
            title: { state: 'available' as const, value: `Page ${pageId}` },
            version: { state: 'available' as const, value: 1 },
            ownerId: { state: 'available' as const, value: 'owner-1' },
            modifiedAt: { state: 'available' as const, value: '2026-12-06T10:00:00.000Z' },
            content: { state: 'available' as const, text: 'Current spec', reasons: [] },
            classification: 'unverified' as const,
          },
          labels: { state: 'not-requested' as const },
          versions: { state: 'not-requested' as const },
        })),
        ...['229706', '229707'].map((pageId) => ({
          state: 'not-collected' as const,
          pageId,
          url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
          referencedBy: [],
          reason: 'limit-reached' as const,
        })),
      ],
      expected:
        'Collected all 5 attempted Confluence pages within the cap; 2 additional referenced pages exceeded the cap.',
    },
    {
      name: '2 collected of 3 attempted with 1 failed and 0 capped',
      fetchedCount: 3,
      cappedCount: 0,
      pageStates: [
        ...['229701', '229702'].map((pageId) => ({
          state: 'collected' as const,
          pageId,
          url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
          referencedBy: [],
          collectedAt: '2026-12-07T10:00:00.000Z',
          data: {
            title: { state: 'available' as const, value: `Page ${pageId}` },
            version: { state: 'available' as const, value: 1 },
            ownerId: { state: 'available' as const, value: 'owner-1' },
            modifiedAt: { state: 'available' as const, value: '2026-12-06T10:00:00.000Z' },
            content: { state: 'available' as const, text: 'Current spec', reasons: [] },
            classification: 'unverified' as const,
          },
          labels: { state: 'not-requested' as const },
          versions: { state: 'not-requested' as const },
        })),
        {
          state: 'failed' as const,
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [],
          reason: 'upstream-error' as const,
          attemptedAt: '2026-12-07T10:00:00.000Z',
        },
      ],
      expected: 'Only 2 of 3 attempted Confluence pages were collected (1 failed or unavailable).',
    },
    {
      name: '1 collected, 1 rate-limited attempt, 1 not requested due to stop, 1 capped',
      fetchedCount: 2,
      cappedCount: 1,
      pageStates: [
        {
          state: 'collected' as const,
          pageId: '229701',
          url: '/wiki/pages/viewpage.action?pageId=229701',
          referencedBy: [],
          collectedAt: '2026-12-07T10:00:00.000Z',
          data: {
            title: { state: 'available' as const, value: 'Page 229701' },
            version: { state: 'available' as const, value: 1 },
            ownerId: { state: 'available' as const, value: 'owner-1' },
            modifiedAt: { state: 'available' as const, value: '2026-12-06T10:00:00.000Z' },
            content: { state: 'available' as const, text: 'Current spec', reasons: [] },
            classification: 'unverified' as const,
          },
          labels: { state: 'not-requested' as const },
          versions: { state: 'not-requested' as const },
        },
        {
          state: 'unavailable' as const,
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [],
          reason: 'rate-limited' as const,
          attemptedAt: '2026-12-07T10:00:00.000Z',
        },
        {
          state: 'not-collected' as const,
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [],
          reason: 'rate-limited' as const,
        },
        {
          state: 'not-collected' as const,
          pageId: '229704',
          url: '/wiki/pages/viewpage.action?pageId=229704',
          referencedBy: [],
          reason: 'limit-reached' as const,
        },
      ],
      expected:
        'Only 1 of 2 attempted Confluence pages were collected (1 failed or unavailable); 1 additional referenced page exceeded the cap; 1 referenced page could not be requested.',
    },
  ])(
    'discloses exact collected/attempted/capped counts for $name',
    ({ fetchedCount, cappedCount, pageStates, expected }) => {
      const at = '2026-12-07T10:00:00.000Z';
      const confluence = toConfluenceSourceResult({
        state: 'completed',
        collectedAt: at,
        totalReferences: pageStates.length,
        fetchedCount,
        cappedCount,
        jiraHasMore: false,
        jiraDescriptionsPartial: false,
        pageStates,
      });
      const context = assembleReleaseContext(
        {
          ...blockerContext,
          coverage: { ...blockerContext.coverage, firstCollectedAt: at, lastCollectedAt: at },
        },
        { confluence },
      );
      const report = evaluateReleaseRisk(context);
      expect(report.unavailableSources).toContainEqual({
        source: 'confluence',
        label: 'Confluence',
        state: 'partial',
        message: expected,
      });
    },
  );
});
