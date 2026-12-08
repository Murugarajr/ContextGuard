import { describe, expect, it } from 'vitest';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  DECISION_CHANGED_AFTER_WORK_DEDUCTION,
  DECISION_CHANGED_AFTER_WORK_RULE_ID,
  DECISION_DRIFT_RULE_ID,
  describeIssuePostWorkVersions,
  describePostWorkByIssue,
  evaluateDecisionDrift,
  joinWithAnd,
} from '../../src/shared/drift/decisionDrift';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import {
  evaluateStaleRequirements,
  STALE_REQUIREMENT_RULE_ID,
} from '../../src/shared/risk/staleRequirements';
import type {
  ConfluenceList,
  ConfluencePageData,
  ConfluenceVersion,
  ReleaseConfluenceResult,
} from '../../src/shared/types/confluence';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

const PAGE_ID = '3964962';
const collectedAt = '2026-12-08T16:00:00.000Z';

// Mirrors the live 5.4.0 ADR-63 timeline: v1 → work starts → v2 → PAY-159 updated → v3.
const V1_AT = '2026-12-08T12:16:06.420Z';
const PAY_158_UPDATED = '2026-12-08T12:22:19.416Z';
const V2_AT = '2026-12-08T12:23:58.675Z';
const PAY_159_UPDATED = '2026-12-08T12:26:25.884Z';
const PAY_160_UPDATED = '2026-12-08T12:20:00.000Z';
const V3_AT = '2026-12-08T15:48:28.421Z';

function inProgress(id: string, key: string, updatedAt: string): ReleaseIssue {
  return {
    ...blockerIssue,
    id,
    key,
    url: `/browse/${key}`,
    status: 'In Progress',
    statusCategory: 'indeterminate',
    labels: { state: 'available', value: [] },
    resolution: { state: 'available', value: null },
    updatedAt,
    descriptionReferences: referencesFor(document(textLink(pageUrl(PAGE_ID)))),
  };
}

function pageData(version: number, modifiedAt: string): ConfluencePageData {
  return {
    title: { state: 'available', value: 'ADR-63 Settlement Retry Policy' },
    version: { state: 'available', value: version },
    ownerId: { state: 'available', value: 'owner-1' },
    modifiedAt: { state: 'available', value: modifiedAt },
    content: { state: 'available', text: '## Decision\nSwitch retries to backoff.', reasons: [] },
    classification: 'unverified',
  };
}

const at = (value: string) => ({ state: 'available' as const, value });

function versionList(
  items: ConfluenceVersion[],
  state: 'available' | 'partial' = 'available',
  reasons: string[] = [],
): ConfluenceList<ConfluenceVersion> {
  return {
    state,
    items,
    evidence: [],
    coverage: { pagesRetrieved: 1, hasMore: state === 'partial', scope: 'visible-page-versions' },
    reasons,
  };
}

const fullHistory = versionList([
  { number: 3, createdAt: at(V3_AT) },
  { number: 2, createdAt: at(V2_AT) },
  { number: 1, createdAt: at(V1_AT) },
]);

function contextFor(
  issues: ReleaseIssue[],
  versions: ConfluenceList<ConfluenceVersion>,
  page: ConfluencePageData = pageData(3, V3_AT),
) {
  const result: ReleaseConfluenceResult = {
    state: 'completed',
    collectedAt,
    totalReferences: 1,
    fetchedCount: 1,
    cappedCount: 0,
    pageStates: [
      {
        state: 'collected',
        pageId: PAGE_ID,
        url: `/wiki/pages/viewpage.action?pageId=${PAGE_ID}`,
        referencedBy: issues.map((issue) => ({
          issueId: issue.id,
          issueKey: issue.key,
          issueUrl: issue.url,
          collectedAt,
        })),
        collectedAt,
        data: page,
        labels: { state: 'not-requested' },
        versions,
      },
    ],
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
  };
  return assembleReleaseContext(
    { ...blockerContext, issues },
    { confluence: toConfluenceSourceResult(result) },
  );
}

function changedAfterWork(context: ReturnType<typeof contextFor>) {
  const report = evaluateDecisionDrift(context);
  const evaluation = report.evaluations.find(
    (item) => item.ruleId === DECISION_CHANGED_AFTER_WORK_RULE_ID && item.outcome === 'match',
  );
  const finding = report.findings.find(
    (item) => item.ruleId === DECISION_CHANGED_AFTER_WORK_RULE_ID,
  );
  return { report, evaluation, finding };
}

describe('joinWithAnd and post-work formatting helpers', () => {
  it('joins one, two, and three or more items with natural conjunctions', () => {
    expect(joinWithAnd([])).toBe('');
    expect(joinWithAnd(['PAY-1'])).toBe('PAY-1');
    expect(joinWithAnd(['PAY-1', 'PAY-2'])).toBe('PAY-1 and PAY-2');
    expect(joinWithAnd(['PAY-1', 'PAY-2', 'PAY-3'])).toBe('PAY-1, PAY-2, and PAY-3');
  });

  it('describes singular, plural, empty, partial, and unavailable per-issue version lists', () => {
    const base = { issueKey: 'PAY-1', issueUpdatedAt: PAY_158_UPDATED };
    expect(describeIssuePostWorkVersions({ ...base, versions: [3], coverage: 'complete' })).toBe(
      'post-work version: v3',
    );
    expect(describeIssuePostWorkVersions({ ...base, versions: [2, 3], coverage: 'complete' })).toBe(
      'post-work versions: v2, v3',
    );
    expect(describeIssuePostWorkVersions({ ...base, versions: [], coverage: 'complete' })).toBe(
      'no timestamped post-work versions in collected history',
    );
    expect(describeIssuePostWorkVersions({ ...base, versions: [3], coverage: 'partial' })).toBe(
      'post-work version observed in partial history: v3',
    );
    expect(describeIssuePostWorkVersions({ ...base, versions: [], coverage: 'unavailable' })).toBe(
      'post-work versions undetermined',
    );
    expect(
      describePostWorkByIssue([
        { ...base, versions: [2, 3], coverage: 'complete' },
        { issueKey: 'PAY-2', issueUpdatedAt: PAY_159_UPDATED, versions: [3], coverage: 'partial' },
        {
          issueKey: 'PAY-3',
          issueUpdatedAt: PAY_159_UPDATED,
          versions: [],
          coverage: 'unavailable',
        },
      ]),
    ).toBe('PAY-1: v2, v3; PAY-2: v3 (partial history); PAY-3: undetermined');
  });
});

describe('decision-changed-after-work explanations', () => {
  it('uses singular wording and the issue’s own timestamp for one affected issue', () => {
    const { finding, evaluation, report } = changedAfterWork(
      contextFor([inProgress('158', 'PAY-158', PAY_158_UPDATED)], fullHistory),
    );

    expect(finding).toMatchObject({
      severity: 'medium',
      scoreImpact: DECISION_CHANGED_AFTER_WORK_DEDUCTION,
      affectedObjects: ['ADR-63 Settlement Retry Policy', 'PAY-158'],
      recommendedAction:
        'Review v3 edits on ADR-63 Settlement Retry Policy and align implementation or acceptance criteria on PAY-158.',
    });
    expect(finding?.explanation).toBe(
      `Explicit decision page ADR-63 Settlement Retry Policy reached v3 (${V3_AT}), classified via Page title ("ADR-63 Settlement Retry Policy"). ` +
        'In Progress issue PAY-158 was last updated before the page change. ' +
        `PAY-158 last updated at ${PAY_158_UPDATED} (post-work versions: v2, v3).`,
    );
    expect(evaluation?.versionHistory).toMatchObject({
      postWorkVersions: [2, 3],
      postWorkByIssue: [
        {
          issueKey: 'PAY-158',
          issueUpdatedAt: PAY_158_UPDATED,
          versions: [2, 3],
          coverage: 'complete',
        },
      ],
    });
    // Complete history carries no limitation note and no page-level fail-closed history item.
    expect(evaluation?.versionHistory?.limitationNote).toBeUndefined();
    expect(report.notEvaluatedCount).toBe(0);
  });

  it('uses plural wording with each issue’s own timestamp and post-work version set', () => {
    const { finding, evaluation, report } = changedAfterWork(
      contextFor(
        [
          inProgress('158', 'PAY-158', PAY_158_UPDATED),
          inProgress('159', 'PAY-159', PAY_159_UPDATED),
        ],
        fullHistory,
      ),
    );

    expect(report.findings).toHaveLength(1);
    expect(finding?.scoreImpact).toBe(DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(finding?.explanation).toContain(
      'In Progress issues PAY-158 and PAY-159 were last updated before the page change.',
    );
    expect(finding?.explanation).toContain(
      `PAY-158 last updated at ${PAY_158_UPDATED} (post-work versions: v2, v3); ` +
        `PAY-159 last updated at ${PAY_159_UPDATED} (post-work version: v3).`,
    );
    // The old singular, first-match-only wording must not reappear.
    expect(finding?.explanation).not.toContain('was last updated (PAY-158 at');
    expect(finding?.explanation).not.toContain('Post-work versions observed in history');
    expect(finding?.recommendedAction).toContain('on PAY-158 and PAY-159.');
    expect(evaluation?.versionHistory?.postWorkVersions).toEqual([2, 3]);
    expect(evaluation?.versionHistory?.postWorkByIssue).toEqual([
      {
        issueKey: 'PAY-158',
        issueUpdatedAt: PAY_158_UPDATED,
        versions: [2, 3],
        coverage: 'complete',
      },
      { issueKey: 'PAY-159', issueUpdatedAt: PAY_159_UPDATED, versions: [3], coverage: 'complete' },
    ]);
  });

  it('lists three affected issues with an Oxford-comma conjunction and distinct timestamps', () => {
    const { finding } = changedAfterWork(
      contextFor(
        [
          inProgress('158', 'PAY-158', PAY_158_UPDATED),
          inProgress('159', 'PAY-159', PAY_159_UPDATED),
          inProgress('160', 'PAY-160', PAY_160_UPDATED),
        ],
        fullHistory,
      ),
    );

    expect(finding?.explanation).toContain(
      'In Progress issues PAY-158, PAY-159, and PAY-160 were last updated before the page change.',
    );
    expect(finding?.explanation).toContain(
      `PAY-159 last updated at ${PAY_159_UPDATED} (post-work version: v3)`,
    );
    expect(finding?.explanation).toContain(
      `PAY-160 last updated at ${PAY_160_UPDATED} (post-work versions: v2, v3)`,
    );
  });

  it('excludes an In Progress issue updated after the latest page change', () => {
    // At v2, PAY-159 (updated after v2) must not be affected.
    const { finding, evaluation } = changedAfterWork(
      contextFor(
        [
          inProgress('158', 'PAY-158', PAY_158_UPDATED),
          inProgress('159', 'PAY-159', PAY_159_UPDATED),
        ],
        versionList([
          { number: 2, createdAt: at(V2_AT) },
          { number: 1, createdAt: at(V1_AT) },
        ]),
        pageData(2, V2_AT),
      ),
    );

    expect(finding?.affectedObjects).toEqual(['ADR-63 Settlement Retry Policy', 'PAY-158']);
    expect(finding?.explanation).toContain('In Progress issue PAY-158 was last updated');
    expect(finding?.explanation).not.toContain('PAY-159');
    expect(evaluation?.versionHistory?.postWorkByIssue).toEqual([
      { issueKey: 'PAY-158', issueUpdatedAt: PAY_158_UPDATED, versions: [2], coverage: 'complete' },
    ]);
  });

  it('discloses partial version history per issue while keeping the -10 match and fail-closed note', () => {
    const { finding, evaluation, report } = changedAfterWork(
      contextFor(
        [
          inProgress('158', 'PAY-158', PAY_158_UPDATED),
          inProgress('159', 'PAY-159', PAY_159_UPDATED),
        ],
        versionList([{ number: 3, createdAt: at(V3_AT) }], 'partial', ['page-limit-reached']),
      ),
    );

    expect(finding?.scoreImpact).toBe(DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(finding?.explanation).toContain(
      `PAY-158 last updated at ${PAY_158_UPDATED} (post-work version observed in partial history: v3); ` +
        `PAY-159 last updated at ${PAY_159_UPDATED} (post-work version observed in partial history: v3).`,
    );
    // The page-level limitation is carried once as structured data, not repeated in the explanation.
    expect(finding?.explanation).not.toContain('Confluence version history is partial');
    expect(evaluation?.versionHistory?.limitationNote).toBe(
      'Confluence version history is partial (page-limit-reached); post-work version lists may be incomplete.',
    );
    expect(
      evaluation?.versionHistory?.postWorkByIssue?.every((item) => item.coverage === 'partial'),
    ).toBe(true);
    // The separate page-level fail-closed not-evaluated disclosure is preserved and tagged.
    expect(report.evaluations).toContainEqual(
      expect.objectContaining({
        ruleId: DECISION_DRIFT_RULE_ID,
        targetId: PAGE_ID,
        outcome: 'not-evaluated',
        basis: 'version-history',
        reason:
          'Confluence version history is partial (page-limit-reached); complete version timeline could not be verified.',
      }),
    );
    expect(report.notEvaluatedCount).toBe(1);
  });

  it('marks entries without valid timestamps as partial coverage instead of treating history as complete', () => {
    const { finding, evaluation } = changedAfterWork(
      contextFor(
        [inProgress('158', 'PAY-158', PAY_158_UPDATED)],
        versionList([
          { number: 3, createdAt: at(V3_AT) },
          { number: 2, createdAt: { state: 'unavailable', reason: 'missing' } },
          { number: 1, createdAt: at(V1_AT) },
        ]),
      ),
    );

    expect(finding?.explanation).toContain(
      `PAY-158 last updated at ${PAY_158_UPDATED} (post-work version observed in partial history: v3).`,
    );
    expect(finding?.explanation).not.toContain('lacks a valid timestamp');
    expect(evaluation?.versionHistory?.limitationNote).toBe(
      '1 Confluence version entry lacks a valid timestamp; post-work version lists may be incomplete.',
    );
    expect(evaluation?.versionHistory?.postWorkByIssue).toEqual([
      { issueKey: 'PAY-158', issueUpdatedAt: PAY_158_UPDATED, versions: [3], coverage: 'partial' },
    ]);
  });

  it('states that post-work versions could not be determined when history is unavailable or not collected', () => {
    const unavailable = changedAfterWork(
      contextFor(
        [
          inProgress('158', 'PAY-158', PAY_158_UPDATED),
          inProgress('159', 'PAY-159', PAY_159_UPDATED),
        ],
        { state: 'failed', reason: 'upstream-error', attemptedAt: collectedAt },
      ),
    );
    expect(unavailable.finding?.scoreImpact).toBe(DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(unavailable.finding?.explanation).toContain(
      `PAY-158 last updated at ${PAY_158_UPDATED} (post-work versions undetermined); ` +
        `PAY-159 last updated at ${PAY_159_UPDATED} (post-work versions undetermined).`,
    );
    expect(unavailable.finding?.explanation).not.toContain('Confluence version history was');
    expect(unavailable.evaluation?.versionHistory?.limitationNote).toBe(
      'Confluence version history was unavailable (upstream-error); post-work versions per issue could not be determined.',
    );
    expect(unavailable.finding?.explanation).not.toContain('post-work version:');
    expect(unavailable.evaluation?.versionHistory?.postWorkVersions).toBeUndefined();
    expect(unavailable.evaluation?.versionHistory?.postWorkByIssue).toEqual([
      {
        issueKey: 'PAY-158',
        issueUpdatedAt: PAY_158_UPDATED,
        versions: [],
        coverage: 'unavailable',
      },
      {
        issueKey: 'PAY-159',
        issueUpdatedAt: PAY_159_UPDATED,
        versions: [],
        coverage: 'unavailable',
      },
    ]);

    const notRequested = changedAfterWork(
      contextFor([inProgress('158', 'PAY-158', PAY_158_UPDATED)], { state: 'not-requested' }),
    );
    expect(notRequested.finding?.explanation).toContain(
      `PAY-158 last updated at ${PAY_158_UPDATED} (post-work versions undetermined).`,
    );
    expect(notRequested.evaluation?.versionHistory?.limitationNote).toBe(
      'Confluence version history was not collected; post-work versions per issue could not be determined.',
    );
    // Not-collected history carries no page-level not-evaluated item, only the limitation note.
    expect(
      notRequested.report.evaluations.some(
        (item) => item.outcome === 'not-evaluated' && item.basis === 'version-history',
      ),
    ).toBe(false);
  });
});

describe('decision-changed-after-work overlap with stale-requirement', () => {
  it('suppresses the stale-requirement deduction that would otherwise fire for the same page', () => {
    const doneIssue: ReleaseIssue = {
      ...inProgress('157', 'PAY-157', PAY_158_UPDATED),
      status: 'Done',
      statusCategory: 'done',
    };
    const context = contextFor(
      [
        doneIssue,
        inProgress('158', 'PAY-158', PAY_158_UPDATED),
        inProgress('159', 'PAY-159', PAY_159_UPDATED),
      ],
      fullHistory,
    );

    // Standalone, the stale-requirement rule matches: the page changed after Done work.
    const stale = evaluateStaleRequirements(context, Date.parse(collectedAt));
    expect(stale.findings.map((item) => item.id)).toEqual([
      `${STALE_REQUIREMENT_RULE_ID}:${PAGE_ID}`,
    ]);

    const report = evaluateReleaseRisk(context);
    expect(report.findings.some((item) => item.ruleId === STALE_REQUIREMENT_RULE_ID)).toBe(false);
    const drift = report.findings.filter(
      (item) => item.ruleId === DECISION_CHANGED_AFTER_WORK_RULE_ID,
    );
    expect(drift).toHaveLength(1);
    expect(drift[0]?.scoreImpact).toBe(DECISION_CHANGED_AFTER_WORK_DEDUCTION);
    expect(drift[0]?.explanation).toContain('In Progress issues PAY-158 and PAY-159');
    expect(drift[0]?.explanation).not.toContain('PAY-157');
  });
});
