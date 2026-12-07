import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toTeamworkGraphSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  DEPENDENCY_NOT_READY_DEDUCTION,
  DEPENDENCY_READINESS_RULE_ID,
  evaluateDependencyReadiness,
} from '../../src/shared/risk/dependencyReadiness';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { ReleaseDependencyResult } from '../../src/shared/types/dependency';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

const collectedAt = '2026-12-07T12:00:00.000Z';

function issueWithExternalLink(
  id = '101',
  key = 'PAY-1',
  targetId = '901',
  targetKey = 'PLAT-9',
): ReleaseIssue {
  return {
    ...blockerIssue,
    id,
    key,
    url: `/browse/${key}`,
    labels: { state: 'available', value: [] },
    resolution: { state: 'available', value: null },
    jiraContext: normalizeJiraContext(
      {
        issuelinks: [
          {
            id: '501',
            type: {
              id: '10000',
              name: 'Blocks',
              inward: 'is blocked by',
              outward: 'blocks',
            },
            inwardIssue: { id: targetId, key: targetKey },
          },
        ],
      },
      key,
      collectedAt,
    ),
  };
}

function dependencyResult(
  dependencyStates: Extract<ReleaseDependencyResult, { state: 'completed' }>['dependencyStates'],
): ReleaseDependencyResult {
  return {
    state: 'completed',
    collectedAt,
    totalTargetsDiscovered: dependencyStates.length,
    fetchedRequests: 1,
    cappedCount: dependencyStates.filter(
      (item) => item.state === 'not-collected' && item.reason === 'limit-reached',
    ).length,
    dependencyStates,
    jiraHasMore: false,
  };
}

describe('dependencyReadiness deterministic rule', () => {
  it('evaluates Done (statusCategory.key === done) dependency as ready with zero deduction', () => {
    const teamworkGraph = toTeamworkGraphSourceResult(
      dependencyResult([
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'PLAT-9',
          summary: 'Provision gateway',
          title: 'PLAT-9: Provision gateway',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/PLAT-9',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'Done',
          statusCategoryKey: 'done',
          resolvedAt: '2026-12-06T12:00:00.000Z',
          readiness: 'ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
        },
      ]),
    );

    const context = assembleReleaseContext(
      { ...blockerContext, issues: [issueWithExternalLink()] },
      { teamworkGraph },
    );
    const report = evaluateDependencyReadiness(context);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.evaluations[0]).toMatchObject({
      targetIssueId: '901',
      targetKey: 'PLAT-9',
      outcome: 'no-match',
    });
  });

  it('produces a critical -20 finding when an external dependency is To Do or In Progress', () => {
    const teamworkGraph = toTeamworkGraphSourceResult(
      dependencyResult([
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'PLAT-9',
          summary: 'Provision gateway',
          title: 'PLAT-9: Provision gateway',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/PLAT-9',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'In Progress',
          statusCategoryKey: 'indeterminate',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
        },
      ]),
    );

    const context = assembleReleaseContext(
      { ...blockerContext, issues: [issueWithExternalLink()] },
      { teamworkGraph },
    );
    const report = evaluateDependencyReadiness(context);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      id: 'dependency-not-ready:901',
      ruleId: DEPENDENCY_READINESS_RULE_ID,
      type: 'dependency',
      severity: 'critical',
      scoreImpact: DEPENDENCY_NOT_READY_DEDUCTION,
      affectedObjects: ['PLAT-9', 'PAY-1'],
    });
  });

  it('marks missing/ambiguous statusCategoryKey, omitted, capped, denied, and unrequested items as not-evaluated without deducting', () => {
    const teamworkGraph = toTeamworkGraphSourceResult(
      dependencyResult([
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'PLAT-9',
          summary: 'Ambiguous status',
          title: 'PLAT-9: Ambiguous status',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/PLAT-9',
          relationshipBasis: 'BLOCKED_BY',
          readiness: 'unavailable',
          readinessReason: 'malformed',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
        },
        {
          state: 'unavailable',
          targetIssueId: '902',
          targetKey: 'SEC-2',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          reason: 'omitted-or-inaccessible',
          attemptedAt: collectedAt,
        },
        {
          state: 'not-collected',
          targetIssueId: '903',
          targetKey: 'OPS-3',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          reason: 'limit-reached',
        },
      ]),
    );

    const context = assembleReleaseContext(
      { ...blockerContext, issues: [issueWithExternalLink()] },
      { teamworkGraph },
    );
    const report = evaluateDependencyReadiness(context);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(0);
    expect(report.notEvaluatedCount).toBe(3);
  });

  it('never double-deducts for in-release issues even if present in Teamwork Graph payload', () => {
    const teamworkGraph = toTeamworkGraphSourceResult(
      dependencyResult([
        {
          state: 'collected',
          targetIssueId: '101',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/101',
          targetKey: 'PAY-1',
          summary: 'In-release issue',
          title: 'PAY-1: In-release issue',
          webUrl: 'https://contextguard-dev.atlassian.net/browse/PAY-1',
          relationshipBasis: 'BLOCKED_BY',
          statusName: 'To Do',
          statusCategoryKey: 'new',
          readiness: 'not-ready',
          readinessReason: 'missing',
          referencedBy: [],
          collectedAt,
        },
      ]),
    );

    const context = assembleReleaseContext(blockerContext, { teamworkGraph });
    const report = evaluateDependencyReadiness(context);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(0);
  });

  it('reports hinted external blockers as not-evaluated when Teamwork Graph is denied or unavailable', () => {
    const deniedContext = assembleReleaseContext(
      { ...blockerContext, issues: [issueWithExternalLink()] },
      { teamworkGraph: { state: 'denied', code: 'access-denied', attemptedAt: collectedAt } },
    );
    const report = evaluateDependencyReadiness(deniedContext);
    expect(report.findings).toEqual([]);
    expect(report.notEvaluatedCount).toBe(1);
    expect(report.evaluations[0]).toMatchObject({
      targetIssueId: '901',
      targetKey: 'PLAT-9',
      outcome: 'not-evaluated',
    });
  });

  it('keeps source-query-failed hinted items as not-evaluated without falsely deducting', () => {
    const teamworkGraph = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt,
      totalTargetsDiscovered: 1,
      fetchedRequests: 2,
      cappedCount: 0,
      jiraHasMore: false,
      sourceFailures: [
        {
          issueId: '101',
          issueKey: 'PAY-1',
          issueUrl: '/browse/PAY-1',
          state: 'failed',
          reason: 'graphql-error',
          attemptedAt: collectedAt,
        },
      ],
      dependencyStates: [
        {
          state: 'not-collected',
          targetIssueId: '901',
          targetKey: 'PLAT-9',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          reason: 'source-query-failed',
          sourceFailureReason: 'graphql-error',
        },
      ],
    });

    const context = assembleReleaseContext(
      { ...blockerContext, issues: [issueWithExternalLink()] },
      { teamworkGraph },
    );
    const report = evaluateDependencyReadiness(context);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(0);
    expect(report.notEvaluatedCount).toBe(1);
    expect(report.evaluations[0]).toMatchObject({
      targetIssueId: '901',
      targetKey: 'PLAT-9',
      outcome: 'not-evaluated',
      reason: expect.stringContaining('PAY-1 failed Teamwork Graph query (graphql-error)'),
    });
  });
});
