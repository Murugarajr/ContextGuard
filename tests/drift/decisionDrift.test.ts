import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
  toTeamworkGraphSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  DECISION_CHANGED_AFTER_WORK_DEDUCTION,
  DECISION_CHANGED_AFTER_WORK_RULE_ID,
  DECISION_SUPERSEDED_DEDUCTION,
  DECISION_SUPERSEDED_RULE_ID,
  DONE_WORK_UNREADY_DEPENDENCY_DEDUCTION,
  DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
  evaluateDecisionDrift,
} from '../../src/shared/drift/decisionDrift';
import { extractPageCues } from '../../src/shared/drift/pageCues';
import type {
  ConfluencePageData,
  ReleaseConfluenceResult,
} from '../../src/shared/types/confluence';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

const collectedAt = '2026-12-07T14:00:00.000Z';

function makeIssue(overrides: Partial<ReleaseIssue> = {}): ReleaseIssue {
  return {
    ...blockerIssue,
    labels: { state: 'available', value: [] },
    resolution: { state: 'available', value: null },
    updatedAt: '2026-12-07T10:00:00.000Z',
    descriptionReferences: referencesFor(document(textLink(pageUrl('229702')))),
    ...overrides,
  };
}

function pageData(overrides: Partial<ConfluencePageData> = {}): ConfluencePageData {
  return {
    title: { state: 'available', value: 'ADR-04: Refund Processing Architecture' },
    version: { state: 'available', value: 1 },
    ownerId: { state: 'available', value: 'owner-1' },
    modifiedAt: { state: 'available', value: '2026-12-07T09:00:00.000Z' },
    content: {
      state: 'available',
      text: '## Decision\nProcess refunds synchronously.',
      reasons: [],
    },
    classification: 'unverified',
    ...overrides,
  };
}

function confluenceResult(
  pageStates: Extract<ReleaseConfluenceResult, { state: 'completed' }>['pageStates'],
): ReleaseConfluenceResult {
  return {
    state: 'completed',
    collectedAt,
    totalReferences: pageStates.length,
    fetchedCount: pageStates.filter((s) => s.state === 'collected').length,
    cappedCount: pageStates.filter(
      (s) => s.state === 'not-collected' && s.reason === 'limit-reached',
    ).length,
    pageStates,
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
  };
}

describe('extractPageCues', () => {
  it.each([
    ['Status: Superseded by ADR-09', 'superseded'],
    ['Status - Deprecated', 'deprecated'],
    ['[Rejected] Legacy design', 'rejected'],
    ['Superseded by the v2 gateway spec', 'superseded'],
  ])('detects explicit superseded/deprecated/rejected line marker (%s)', (line, expected) => {
    const res = extractPageCues({
      title: 'Payment Spec',
      content: { state: 'available', text: `${line}\nDetails follow.`, reasons: [] },
    });
    expect(res.supersededStatus).toBe(expected);
    expect(res.isDecisionOrSpec).toBe(true);
    expect(res.cues).toContainEqual(
      expect.objectContaining({ kind: 'status-marker', sourceField: 'content' }),
    );
  });

  it('leaves generic notes unflagged as decision/spec without cues', () => {
    const res = extractPageCues({
      title: 'Team Meeting Notes',
      content: { state: 'available', text: 'Discussed sprint velocity.', reasons: [] },
    });
    expect(res.isDecisionOrSpec).toBe(false);
    expect(res.supersededStatus).toBeUndefined();
    expect(res.cues).toEqual([]);
  });
});

describe('evaluateDecisionDrift deterministic rules', () => {
  it('returns no-match on a clean v1 decision page modified before active work updated', () => {
    const issue = makeIssue({ status: 'In Progress', statusCategory: 'indeterminate' });
    const confluence = toConfluenceSourceResult(
      confluenceResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: issue.id, issueKey: issue.key, issueUrl: issue.url, collectedAt },
          ],
          collectedAt,
          data: pageData({ version: { state: 'available', value: 1 } }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ]),
    );

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [issue] }, { confluence }),
    );
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.suppressedStalePageIds).toEqual([]);
  });

  it('detects decision-superseded (-15, high) when unresolved Jira work references a Superseded/Deprecated/Rejected page', () => {
    const issue = makeIssue({ id: '101', key: 'PAY-1', statusCategory: 'new' });
    const confluence = toConfluenceSourceResult(
      confluenceResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: issue.id, issueKey: issue.key, issueUrl: issue.url, collectedAt },
          ],
          collectedAt,
          data: pageData({
            version: { state: 'available', value: 2 },
            modifiedAt: { state: 'available', value: '2026-12-07T08:00:00.000Z' },
            content: {
              state: 'available',
              text: 'Status: Superseded\nSee ADR-05 instead.',
              reasons: [],
            },
          }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ]),
    );

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [issue] }, { confluence }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      id: `${DECISION_SUPERSEDED_RULE_ID}:229702`,
      ruleId: DECISION_SUPERSEDED_RULE_ID,
      type: 'decision-drift',
      severity: 'high',
      scoreImpact: DECISION_SUPERSEDED_DEDUCTION,
      affectedObjects: ['ADR-04: Refund Processing Architecture', 'PAY-1'],
    });
    expect(report.findings[0]?.evidence.map((e) => e.source)).toEqual(['confluence', 'jira']);
  });

  it('detects decision-changed-after-work (-10, medium) and emits suppressedStalePageIds for overlap control', () => {
    const inProgressIssue = makeIssue({
      id: '102',
      key: 'PAY-2',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      updatedAt: '2026-12-07T11:00:00.000Z',
    });
    const confluence = toConfluenceSourceResult(
      confluenceResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            {
              issueId: inProgressIssue.id,
              issueKey: inProgressIssue.key,
              issueUrl: inProgressIssue.url,
              collectedAt,
            },
          ],
          collectedAt,
          data: pageData({
            version: { state: 'available', value: 3 },
            modifiedAt: { state: 'available', value: '2026-12-07T12:30:00.000Z' },
          }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ]),
    );

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [inProgressIssue] }, { confluence }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      id: `${DECISION_CHANGED_AFTER_WORK_RULE_ID}:229702`,
      ruleId: DECISION_CHANGED_AFTER_WORK_RULE_ID,
      type: 'decision-drift',
      severity: 'medium',
      scoreImpact: DECISION_CHANGED_AFTER_WORK_DEDUCTION,
      affectedObjects: ['ADR-04: Refund Processing Architecture', 'PAY-2'],
    });
    expect(report.suppressedStalePageIds).toEqual(['229702']);
  });

  it('detects Done release work blocked by unready Teamwork Graph dependency with 0 additional score impact', () => {
    const doneIssue = makeIssue({
      id: '101',
      key: 'PAY-1',
      status: 'Done',
      statusCategory: 'done',
      descriptionReferences: referencesFor(null),
    });
    const teamworkGraph = toTeamworkGraphSourceResult({
      state: 'completed',
      collectedAt,
      totalTargetsDiscovered: 1,
      fetchedRequests: 1,
      cappedCount: 0,
      jiraHasMore: false,
      dependencyStates: [
        {
          state: 'collected',
          targetIssueId: '901',
          targetAri: 'ari:cloud:jira:cloud-12345678:issue/901',
          targetKey: 'PLAT-9',
          summary: 'External billing contract',
          title: 'PLAT-9: External billing contract',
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
      ],
    });

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [doneIssue] }, { teamworkGraph }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).toMatchObject({
      id: `${DONE_WORK_UNREADY_DEPENDENCY_RULE_ID}:901`,
      ruleId: DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
      type: 'decision-drift',
      severity: 'medium',
      scoreImpact: DONE_WORK_UNREADY_DEPENDENCY_DEDUCTION,
      affectedObjects: ['PAY-1', 'PLAT-9'],
    });
  });

  it('keeps uncollected, capped, truncated, and missing-timestamp pages fail-closed as not-evaluated', () => {
    const issue = makeIssue({
      id: '101',
      key: 'PAY-1',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      updatedAt: '',
      descriptionReferences: referencesFor(
        document(textLink(pageUrl('229702')), textLink(pageUrl('229703'))),
      ),
    });

    const uncollected = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [issue] }),
    );
    expect(uncollected.findings).toEqual([]);
    expect(uncollected.notEvaluatedCount).toBe(2);

    const truncatedAndCapped = toConfluenceSourceResult(
      confluenceResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: issue.id, issueKey: issue.key, issueUrl: issue.url, collectedAt },
          ],
          collectedAt,
          data: pageData({
            version: { state: 'available', value: 2 },
            content: {
              state: 'partial',
              text: 'Decision background only…',
              reasons: ['character-limit'],
            },
          }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
        {
          state: 'not-collected',
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [
            { issueId: issue.id, issueKey: issue.key, issueUrl: issue.url, collectedAt },
          ],
          reason: 'limit-reached',
        },
      ]),
    );

    const partialReport = evaluateDecisionDrift(
      assembleReleaseContext(
        { ...blockerContext, issues: [issue] },
        { confluence: truncatedAndCapped },
      ),
    );
    expect(partialReport.findings).toEqual([]);
    expect(partialReport.notEvaluatedCount).toBe(3);
  });
});
