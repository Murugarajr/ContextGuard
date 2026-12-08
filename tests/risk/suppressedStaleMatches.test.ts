import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  DECISION_CHANGED_AFTER_WORK_DEDUCTION,
  DECISION_CHANGED_AFTER_WORK_RULE_ID,
} from '../../src/shared/drift/decisionDrift';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import {
  evaluateStaleRequirements,
  STALE_REQUIREMENT_DEDUCTION,
  STALE_REQUIREMENT_RULE_ID,
} from '../../src/shared/risk/staleRequirements';
import { calculateConfidenceScore } from '../../src/shared/risk/scoring';
import type {
  ConfluenceList,
  ConfluencePageData,
  ConfluenceVersion,
  ReleaseConfluenceResult,
} from '../../src/shared/types/confluence';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

const collectedAt = '2026-12-08T19:00:00.000Z';
const DONE_UPDATED = '2026-12-08T18:54:13.304Z';
const WORK_UPDATED = '2026-12-08T18:54:27.875Z';
const V1_AT = '2026-12-08T18:53:59.618Z';
const V2_AT = '2026-12-08T18:54:32.690Z';
const V3_AT = '2026-12-08T18:54:42.979Z';

type PageSpec = { id: string; title: string; modifiedAt?: string; version?: number };

function issue(
  id: string,
  key: string,
  statusCategory: ReleaseIssue['statusCategory'],
  updatedAt: string,
  pageIds: string[],
): ReleaseIssue {
  return {
    ...blockerIssue,
    id,
    key,
    url: `/browse/${key}`,
    status: statusCategory === 'done' ? 'Done' : 'In Progress',
    statusCategory,
    labels: { state: 'available', value: [] },
    resolution: {
      state: 'available',
      value: statusCategory === 'done' ? { id: '10000', name: 'Done' } : null,
    },
    updatedAt,
    descriptionReferences: referencesFor(
      document(...pageIds.map((pageId) => textLink(pageUrl(pageId)))),
    ),
  };
}

function pageData(spec: PageSpec): ConfluencePageData {
  return {
    title: { state: 'available', value: spec.title },
    version: { state: 'available', value: spec.version ?? 3 },
    ownerId: { state: 'available', value: 'owner-1' },
    modifiedAt: { state: 'available', value: spec.modifiedAt ?? V3_AT },
    content: { state: 'available', text: '## Decision\nUse idempotent batches.', reasons: [] },
    classification: 'unverified',
  };
}

const at = (value: string) => ({ state: 'available' as const, value });
const fullHistory: ConfluenceList<ConfluenceVersion> = {
  state: 'available',
  items: [
    { number: 3, createdAt: at(V3_AT) },
    { number: 2, createdAt: at(V2_AT) },
    { number: 1, createdAt: at(V1_AT) },
  ],
  evidence: [],
  coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
  reasons: [],
};

function contextFor(issues: ReleaseIssue[], pages: PageSpec[]) {
  const result: ReleaseConfluenceResult = {
    state: 'completed',
    collectedAt,
    totalReferences: pages.length,
    fetchedCount: pages.length,
    cappedCount: 0,
    pageStates: pages.map((spec) => ({
      state: 'collected' as const,
      pageId: spec.id,
      url: `/wiki/pages/viewpage.action?pageId=${spec.id}`,
      referencedBy: issues
        .filter(
          (item) =>
            item.descriptionReferences.state === 'available' &&
            JSON.stringify(item.descriptionReferences).includes(spec.id),
        )
        .map((item) => ({
          issueId: item.id,
          issueKey: item.key,
          issueUrl: item.url,
          collectedAt,
        })),
      collectedAt,
      data: pageData(spec),
      labels: { state: 'not-requested' as const },
      versions: fullHistory,
    })),
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
  };
  return assembleReleaseContext(
    { ...blockerContext, issues },
    { confluence: toConfluenceSourceResult(result) },
  );
}

const ADR_80: PageSpec = { id: '4456449', title: 'ADR-80 Multi-Issue Drift Regression Check' };
const ADR_81: PageSpec = { id: '4259867', title: 'ADR-81 Single-Issue Drift Regression Check' };

function ruleDeductions(report: ReturnType<typeof evaluateReleaseRisk>, ruleId: string) {
  return report.deductions.filter((item) => item.ruleId === ruleId);
}

describe('suppressed stale-requirement disclosure', () => {
  it('reports no suppressed matches when no page is stale', () => {
    // The page was last modified before the Done issue's update, so nothing is stale.
    const context = contextFor(
      [issue('201', 'PAY-201', 'done', WORK_UPDATED, [ADR_80.id])],
      [{ ...ADR_80, modifiedAt: V1_AT, version: 1 }],
    );
    const report = evaluateReleaseRisk(context);
    expect(evaluateStaleRequirements(context, Date.parse(collectedAt)).findings).toEqual([]);
    expect(report.suppressedFindings).toEqual([]);
    expect(ruleDeductions(report, STALE_REQUIREMENT_RULE_ID)).toEqual([]);
  });

  it('discloses one stale match suppressed by decision-changed-after-work on the same page', () => {
    const context = contextFor(
      [
        issue('201', 'PAY-201', 'done', DONE_UPDATED, [ADR_80.id]),
        issue('202', 'PAY-202', 'indeterminate', WORK_UPDATED, [ADR_80.id]),
      ],
      [ADR_80],
    );
    // Standalone, the stale rule matches this page.
    const standalone = evaluateStaleRequirements(context, Date.parse(collectedAt));
    expect(standalone.findings.map((item) => item.id)).toEqual([
      `${STALE_REQUIREMENT_RULE_ID}:${ADR_80.id}`,
    ]);

    const report = evaluateReleaseRisk(context);
    expect(report.suppressedFindings).toHaveLength(1);
    const [item] = report.suppressedFindings ?? [];
    expect(item).toMatchObject({
      pageId: ADR_80.id,
      pageTitle: ADR_80.title,
      finding: {
        id: `${STALE_REQUIREMENT_RULE_ID}:${ADR_80.id}`,
        ruleId: STALE_REQUIREMENT_RULE_ID,
        scoreImpact: STALE_REQUIREMENT_DEDUCTION,
      },
      suppressedBy: {
        id: `${DECISION_CHANGED_AFTER_WORK_RULE_ID}:${ADR_80.id}`,
        ruleId: DECISION_CHANGED_AFTER_WORK_RULE_ID,
        scoreImpact: DECISION_CHANGED_AFTER_WORK_DEDUCTION,
      },
    });
    expect(item?.finding.explanation).toContain('after Done issue PAY-201 was last updated');
    expect(item?.suppressedBy.title).toBe(
      `Decision or specification changed after work began: ${ADR_80.title} (${ADR_80.id})`,
    );
    // Evidence for the page link is the stale finding's own Confluence evidence.
    expect(item?.finding.evidence[0]).toMatchObject({
      source: 'confluence',
      objectKey: ADR_80.id,
      url: `/wiki/pages/viewpage.action?pageId=${ADR_80.id}`,
      sourceVersion: 3,
    });

    // Scoring is unchanged: only the decision-change deduction applies.
    expect(report.findings.some((f) => f.ruleId === STALE_REQUIREMENT_RULE_ID)).toBe(false);
    expect(ruleDeductions(report, STALE_REQUIREMENT_RULE_ID)).toEqual([]);
    expect(ruleDeductions(report, DECISION_CHANGED_AFTER_WORK_RULE_ID)).toHaveLength(1);
    expect(report.totalDeductions).toBe(DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(report.confidenceScore).toBe(100 - DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(calculateConfidenceScore(report.findings).confidenceScore).toBe(report.confidenceScore);
    expect(
      report.ruleSummaries.find((summary) => summary.ruleId === STALE_REQUIREMENT_RULE_ID),
    ).toMatchObject({ evaluatedCount: 1, notEvaluatedCount: 0, findingCount: 0 });
  });

  it('discloses multiple suppressed matches, one per page, without changing totals', () => {
    const context = contextFor(
      [
        issue('201', 'PAY-201', 'done', DONE_UPDATED, [ADR_80.id, ADR_81.id]),
        issue('202', 'PAY-202', 'indeterminate', WORK_UPDATED, [ADR_80.id, ADR_81.id]),
      ],
      [ADR_80, ADR_81],
    );
    expect(evaluateStaleRequirements(context, Date.parse(collectedAt)).findings).toHaveLength(2);

    const report = evaluateReleaseRisk(context);
    expect(report.suppressedFindings?.map((item) => [item.pageId, item.suppressedBy.id])).toEqual([
      [ADR_80.id, `${DECISION_CHANGED_AFTER_WORK_RULE_ID}:${ADR_80.id}`],
      [ADR_81.id, `${DECISION_CHANGED_AFTER_WORK_RULE_ID}:${ADR_81.id}`],
    ]);
    expect(ruleDeductions(report, STALE_REQUIREMENT_RULE_ID)).toEqual([]);
    expect(ruleDeductions(report, DECISION_CHANGED_AFTER_WORK_RULE_ID)).toHaveLength(2);
    expect(report.totalDeductions).toBe(2 * DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(report.confidenceScore).toBe(100 - 2 * DECISION_CHANGED_AFTER_WORK_DEDUCTION);
  });

  it('keeps a stale match active (and undisclosed as suppressed) when no decision-change finding applies', () => {
    // No In Progress work, so decision-changed-after-work cannot match and nothing suppresses.
    const context = contextFor(
      [issue('201', 'PAY-201', 'done', DONE_UPDATED, [ADR_80.id])],
      [ADR_80],
    );
    const report = evaluateReleaseRisk(context);
    expect(report.suppressedFindings).toEqual([]);
    expect(ruleDeductions(report, STALE_REQUIREMENT_RULE_ID)).toHaveLength(1);
    expect(ruleDeductions(report, DECISION_CHANGED_AFTER_WORK_RULE_ID)).toEqual([]);
    expect(report.totalDeductions).toBe(STALE_REQUIREMENT_DEDUCTION);
  });

  it('only suppresses pages covered by a decision change; other stale pages still deduct', () => {
    const context = contextFor(
      [
        issue('201', 'PAY-201', 'done', DONE_UPDATED, [ADR_80.id, ADR_81.id]),
        issue('202', 'PAY-202', 'indeterminate', WORK_UPDATED, [ADR_80.id]),
      ],
      [ADR_80, ADR_81],
    );
    const report = evaluateReleaseRisk(context);
    expect(report.suppressedFindings?.map((item) => item.pageId)).toEqual([ADR_80.id]);
    expect(ruleDeductions(report, STALE_REQUIREMENT_RULE_ID).map((d) => d.findingId)).toEqual([
      `${STALE_REQUIREMENT_RULE_ID}:${ADR_81.id}`,
    ]);
    expect(report.totalDeductions).toBe(
      DECISION_CHANGED_AFTER_WORK_DEDUCTION + STALE_REQUIREMENT_DEDUCTION,
    );
  });
});
