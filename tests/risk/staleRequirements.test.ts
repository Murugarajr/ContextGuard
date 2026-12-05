import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  evaluateStaleRequirements,
  STALE_PAGE_AGE_DAYS,
  STALE_REQUIREMENT_DEDUCTION,
  STALE_REQUIREMENT_RULE_ID,
} from '../../src/shared/risk/staleRequirements';
import type { ReleaseConfluenceResult } from '../../src/shared/types/confluence';
import type { ConfluencePageData } from '../../src/shared/types/confluence';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

const collectedAt = '2026-12-05T12:00:00.000Z';

function pageData(overrides: Partial<ConfluencePageData> = {}): ConfluencePageData {
  return {
    title: { state: 'available', value: 'Refund Decision Record' },
    version: { state: 'available', value: 2 },
    ownerId: { state: 'available', value: 'owner-1' },
    modifiedAt: { state: 'available', value: '2026-11-20T12:00:00.000Z' },
    content: { state: 'available', text: 'Decision details', reasons: [] },
    classification: 'unverified',
    ...overrides,
  };
}

function completedResult(
  pageStates: Extract<ReleaseConfluenceResult, { state: 'completed' }>['pageStates'],
): ReleaseConfluenceResult {
  return {
    state: 'completed',
    collectedAt,
    totalReferences: pageStates.length,
    fetchedCount: pageStates.filter((item) => item.state === 'collected').length,
    cappedCount: pageStates.filter(
      (item) => item.state === 'not-collected' && item.reason === 'limit-reached',
    ).length,
    pageStates,
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
  };
}

describe('staleRequirements deterministic rule', () => {
  it('evaluates a recently modified Confluence page linked to an open issue as current enough', () => {
    const confluence = toConfluenceSourceResult(
      completedResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
          data: pageData({ modifiedAt: { state: 'available', value: '2026-11-20T12:00:00.000Z' } }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ]),
    );
    const context = assembleReleaseContext(
      {
        ...blockerContext,
        coverage: { ...blockerContext.coverage, lastCollectedAt: collectedAt },
      },
      { confluence },
    );

    const report = evaluateStaleRequirements(context);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(1);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.evaluations[0]).toMatchObject({ pageId: '229702', outcome: 'no-match' });
  });

  it('flags a Confluence page older than 90 days as stale (-5 pts)', () => {
    const confluence = toConfluenceSourceResult(
      completedResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
          data: pageData({ modifiedAt: { state: 'available', value: '2026-08-01T12:00:00.000Z' } }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ]),
    );
    const context = assembleReleaseContext(
      {
        ...blockerContext,
        coverage: { ...blockerContext.coverage, lastCollectedAt: collectedAt },
      },
      { confluence },
    );

    const report = evaluateStaleRequirements(context);
    expect(report.evaluatedCount).toBe(1);
    expect(report.findings).toEqual([
      expect.objectContaining({
        id: `${STALE_REQUIREMENT_RULE_ID}:229702`,
        ruleId: STALE_REQUIREMENT_RULE_ID,
        type: 'stale-requirement',
        severity: 'medium',
        scoreImpact: STALE_REQUIREMENT_DEDUCTION,
        explanation: expect.stringContaining(`${STALE_PAGE_AGE_DAYS}-day freshness threshold`),
        affectedObjects: ['229702', 'PAY-1'],
      }),
    ]);
  });

  it('flags a Confluence page modified after a referencing Done issue was last updated', () => {
    const doneIssue: ReleaseIssue = {
      ...blockerIssue,
      status: 'Done',
      statusCategory: 'done',
      updatedAt: '2026-11-10T10:00:00.000Z',
    };
    const confluence = toConfluenceSourceResult(
      completedResult([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
          ],
          collectedAt,
          data: pageData({ modifiedAt: { state: 'available', value: '2026-11-25T12:00:00.000Z' } }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
      ]),
    );
    const context = assembleReleaseContext(
      {
        ...blockerContext,
        issues: [doneIssue],
        coverage: { ...blockerContext.coverage, lastCollectedAt: collectedAt },
      },
      { confluence },
    );

    const report = evaluateStaleRequirements(context);
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.explanation).toContain('after Done issue PAY-1 was last updated');
  });

  it('marks cap-limited, denied, failed, and unavailable-metadata pages as not-evaluated rather than stale', () => {
    const confluence = toConfluenceSourceResult(
      completedResult([
        {
          state: 'collected',
          pageId: '100',
          url: '/wiki/pages/viewpage.action?pageId=100',
          referencedBy: [],
          collectedAt,
          data: pageData({ modifiedAt: { state: 'unavailable', reason: 'missing' } }),
          labels: { state: 'not-requested' },
          versions: { state: 'not-requested' },
        },
        {
          state: 'not-collected',
          pageId: '101',
          url: '/wiki/pages/viewpage.action?pageId=101',
          referencedBy: [],
          reason: 'limit-reached',
        },
        {
          state: 'denied',
          pageId: '102',
          url: '/wiki/pages/viewpage.action?pageId=102',
          referencedBy: [],
          reason: 'access-denied',
          attemptedAt: collectedAt,
        },
        {
          state: 'failed',
          pageId: '103',
          url: '/wiki/pages/viewpage.action?pageId=103',
          referencedBy: [],
          reason: 'upstream-error',
          attemptedAt: collectedAt,
        },
      ]),
    );
    const context = assembleReleaseContext(
      {
        ...blockerContext,
        coverage: { ...blockerContext.coverage, lastCollectedAt: collectedAt },
      },
      { confluence },
    );

    const report = evaluateStaleRequirements(context);
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(0);
    expect(report.notEvaluatedCount).toBe(4);
    expect(report.evaluations.map((e) => e.outcome)).toEqual([
      'not-evaluated',
      'not-evaluated',
      'not-evaluated',
      'not-evaluated',
    ]);
  });

  it('records referenced pages as not-evaluated when Confluence aggregation has not run', () => {
    const withRef: ReleaseIssue = {
      ...blockerIssue,
      descriptionReferences: referencesFor(document(textLink(pageUrl('229702')))),
    };
    const context = assembleReleaseContext({ ...blockerContext, issues: [withRef] });
    const report = evaluateStaleRequirements(context);
    expect(report.findings).toEqual([]);
    expect(report.notEvaluatedCount).toBe(1);
    expect(report.evaluations[0]).toMatchObject({
      pageId: '229702',
      outcome: 'not-evaluated',
      reason: expect.stringContaining('not been collected'),
    });
  });
});
