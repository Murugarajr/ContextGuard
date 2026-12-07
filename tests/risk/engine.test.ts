import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
  toTeamworkGraphSourceResult,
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

  it('deducts -20 once for cross-release dependency-not-ready, supersedes unresolved linked blocker gap, and avoids double deduction with openBlockers', () => {
    const at = '2026-12-07T12:00:00.000Z';
    const issuePay1 = makeIssue(
      '101',
      'PAY-1',
      {
        issuelinks: [
          {
            id: '501',
            type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { id: '102', key: 'PAY-2', fields: { summary: 'In-release blocker' } },
          },
          {
            id: '502',
            type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { id: '901', key: 'EXT-9' },
          },
        ],
        description: docWithAc('Verify refund flow checks gateway readiness and ledger entries.'),
      },
      { collectedAt: at },
    );
    const issuePay2 = makeIssue(
      '102',
      'PAY-2',
      {
        issuelinks: [],
        description: docWithAc('Verify internal blocker rules for release readiness scoring.'),
      },
      { collectedAt: at, statusCategory: 'indeterminate', status: 'In Progress' },
    );

    const teamworkGraph = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt: at,
      totalTargetsDiscovered: 1,
      fetchedRequests: 2,
      cappedCount: 0,
      jiraHasMore: false,
      dependencyStates: [
        {
          state: 'collected',
          targetIssueId: '102',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/102',
          targetKey: 'PAY-2',
          summary: 'In-release issue',
          title: 'PAY-2: In-release issue',
          webUrl: '/browse/PAY-2',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          collectedAt: at,
        },
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'EXT-9',
          summary: 'External service contract',
          title: 'EXT-9: External service contract',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/EXT-9',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'To Do',
          statusCategoryKey: 'new',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          collectedAt: at,
        },
      ],
    });

    const context = assembleReleaseContext(
      {
        ...blockerContext,
        issues: [issuePay1, issuePay2],
        coverage: { ...blockerContext.coverage, firstCollectedAt: at, lastCollectedAt: at },
      },
      { teamworkGraph },
    );
    const report = evaluateReleaseRisk(context);

    // 100 - 25 (in-release linked blocker PAY-2 blocks PAY-1) - 20 (external dependency EXT-9 not-ready) = 55
    expect(report.totalDeductions).toBe(45);
    expect(report.confidenceScore).toBe(55);
    expect(report.deductions.map((d) => [d.ruleId, d.amount])).toEqual([
      ['unresolved-release-blocker', 25],
      ['dependency-not-ready', 20],
    ]);
    // EXT-9 should not remain as a stale unresolved-linked-blocker gap once evaluated by Teamwork Graph
    expect(report.notEvaluatedItems.filter((item) => item.scope.includes('EXT-9'))).toEqual([]);
  });

  it('discloses Teamwork Graph partial/denied/error states without fabricating findings', () => {
    const at = '2026-12-07T12:00:00.000Z';
    const partial = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt: at,
      totalTargetsDiscovered: 3,
      fetchedRequests: 2,
      cappedCount: 1,
      jiraHasMore: true,
      dependencyStates: [
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'PLAT-1',
          summary: 'Ready dep',
          title: 'PLAT-1: Ready dep',
          webUrl: '/browse/PLAT-1',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'Done',
          statusCategoryKey: 'done',
          readiness: 'ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          collectedAt: at,
        },
        {
          state: 'unavailable',
          targetIssueId: '902',
          targetKey: 'SEC-2',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          reason: 'omitted-or-inaccessible',
          attemptedAt: at,
        },
        {
          state: 'not-collected',
          targetIssueId: '903',
          targetKey: 'OPS-3',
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
        coverage: { ...blockerContext.coverage, firstCollectedAt: at, lastCollectedAt: at },
      },
      { teamworkGraph: partial },
    );
    const report = evaluateReleaseRisk(context);
    expect(report.unavailableSources).toContainEqual({
      source: 'teamworkGraph',
      label: 'Teamwork Graph',
      state: 'partial',
      message: expect.stringContaining(
        'Only 1 of 2 attempted cross-release dependencies were resolved (1 omitted or failed); 1 additional dependency exceeded the cap; more Jira release pages remain uninspected.',
      ),
    });

    const deniedReport = evaluateReleaseRisk(
      assembleReleaseContext(blockerContext, {
        teamworkGraph: { state: 'denied', code: 'access-denied', attemptedAt: at },
      }),
    );
    expect(deniedReport.unavailableSources).toContainEqual({
      source: 'teamworkGraph',
      label: 'Teamwork Graph',
      state: 'denied',
      message: 'Teamwork Graph access was denied for the current user.',
    });

    const sourceFailureReport = evaluateReleaseRisk(
      assembleReleaseContext(
        {
          ...blockerContext,
          coverage: { ...blockerContext.coverage, firstCollectedAt: at, lastCollectedAt: at },
        },
        {
          teamworkGraph: toTeamworkGraphSourceResult({
            state: 'completed',
            collectedAt: at,
            totalTargetsDiscovered: 3,
            fetchedRequests: 2,
            cappedCount: 1,
            jiraHasMore: false,
            sourceFailures: [
              {
                issueId: '101',
                issueKey: 'PAY-122',
                issueUrl: '/browse/PAY-122',
                state: 'failed',
                reason: 'graphql-error',
                attemptedAt: at,
              },
            ],
            dependencyStates: [
              {
                state: 'not-collected',
                targetIssueId: '901',
                targetKey: 'EXT-1',
                referencedBy: [
                  {
                    issueId: '101',
                    issueKey: 'PAY-122',
                    issueUrl: '/browse/PAY-122',
                    collectedAt: at,
                  },
                ],
                reason: 'source-query-failed',
                sourceFailureReason: 'graphql-error',
              },
              {
                state: 'not-collected',
                targetIssueId: '902',
                targetKey: 'EXT-2',
                referencedBy: [
                  {
                    issueId: '101',
                    issueKey: 'PAY-122',
                    issueUrl: '/browse/PAY-122',
                    collectedAt: at,
                  },
                ],
                reason: 'limit-reached',
              },
            ],
          }),
        },
      ),
    );
    expect(sourceFailureReport.unavailableSources).toContainEqual({
      source: 'teamworkGraph',
      label: 'Teamwork Graph',
      state: 'partial',
      message:
        'Teamwork Graph query failed for PAY-122 (graphql-error); 1 additional dependency exceeded the cap; 1 hinted dependency could not be collected.',
    });
  });

  it('integrates Phase 4 decision-drift deductions, suppresses overlapping stale-requirement deductions, and keeps completed-dependency contradiction at 0 extra impact', () => {
    const at = '2026-12-07T14:00:00.000Z';
    const doneIssue = makeIssue(
      '101',
      'PAY-1',
      {
        issuelinks: [
          {
            id: '501',
            type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
            inwardIssue: { id: '901', key: 'EXT-9' },
          },
        ],
        updated: '2026-12-07T10:00:00.000Z',
        description: docWithAc('Verify completed release work alignment and audit logging.'),
      },
      {
        status: 'Done',
        statusCategory: 'done',
        updatedAt: '2026-12-07T10:00:00.000Z',
        collectedAt: at,
      },
    );
    const inProgressIssue = makeIssue(
      '102',
      'PAY-2',
      {
        issuelinks: [],
        updated: '2026-12-07T11:00:00.000Z',
        description: docWithAc('Implement synchronous refund validation against ADR spec.'),
      },
      {
        status: 'In Progress',
        statusCategory: 'indeterminate',
        updatedAt: '2026-12-07T11:00:00.000Z',
        collectedAt: at,
      },
    );

    const confluence = toConfluenceSourceResult({
      state: 'completed',
      collectedAt: at,
      totalReferences: 2,
      fetchedCount: 2,
      cappedCount: 0,
      jiraHasMore: false,
      jiraDescriptionsPartial: false,
      pageStates: [
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
            { issueId: '102', issueKey: 'PAY-2', issueUrl: '/browse/PAY-2', collectedAt: at },
          ],
          collectedAt: at,
          data: {
            title: { state: 'available', value: 'ADR-04: Refund Flow' },
            version: { state: 'available', value: 2 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-12-07T12:00:00.000Z' },
            content: { state: 'available', text: '## Decision\nUpdated spec.', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
        {
          state: 'collected',
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [
            { issueId: '102', issueKey: 'PAY-2', issueUrl: '/browse/PAY-2', collectedAt: at },
          ],
          collectedAt: at,
          data: {
            title: { state: 'available', value: 'Legacy Gateway ADR' },
            version: { state: 'available', value: 1 },
            ownerId: { state: 'available', value: 'owner-1' },
            modifiedAt: { state: 'available', value: '2026-12-07T08:00:00.000Z' },
            content: { state: 'available', text: 'Status: Superseded\nUse v2.', reasons: [] },
            classification: 'unverified',
          },
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ],
    });

    const teamworkGraph = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt: at,
      totalTargetsDiscovered: 1,
      fetchedRequests: 2,
      cappedCount: 0,
      jiraHasMore: false,
      dependencyStates: [
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'EXT-9',
          summary: 'External service',
          title: 'EXT-9: External service',
          webUrl: '/browse/EXT-9',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt: at },
          ],
          collectedAt: at,
        },
      ],
    });

    const context = assembleReleaseContext(
      {
        ...blockerContext,
        issues: [doneIssue, inProgressIssue],
        coverage: { ...blockerContext.coverage, firstCollectedAt: at, lastCollectedAt: at },
      },
      { confluence, teamworkGraph },
    );
    const report = evaluateReleaseRisk(context);

    // 100 - 20 (EXT-9 dependency-not-ready) - 10 (229702 decision-changed-after-work; stale-requirement -5 suppressed!) - 15 (229703 decision-superseded) = 55
    // done-work-unready-dependency (EXT-9 on Done PAY-1) contributes 0 additional points!
    expect(report.totalDeductions).toBe(45);
    expect(report.confidenceScore).toBe(55);
    expect(report.findings.some((f) => f.id === 'stale-requirement:229702')).toBe(false);
    expect(report.findings.some((f) => f.id === 'done-work-unready-dependency:901')).toBe(true);
    expect(report.deductions.map((d) => [d.ruleId, d.amount])).toEqual([
      ['dependency-not-ready', 20],
      ['decision-changed-after-work', 10],
      ['decision-superseded', 15],
    ]);
    expect(report.ruleSummaries).toContainEqual({
      ruleId: 'decision-drift',
      label: 'Decision drift',
      evaluatedCount: 3,
      notEvaluatedCount: 0,
      findingCount: 3,
    });
    expect(report.ruleSummaries).toContainEqual(
      expect.objectContaining({ ruleId: 'stale-requirement', findingCount: 0 }),
    );
  });
});
