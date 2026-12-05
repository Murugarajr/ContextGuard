import { sourceHasData } from '../context/releaseContext';
import type { AggregatedConfluencePageState } from '../types/confluence';
import type { ReleaseContext } from '../types/context';
import type { EvidenceLink } from '../types/evidence';
import type { ReleaseIssue } from '../types/release';
import type {
  RiskFinding,
  StaleRequirementEvaluation,
  StaleRequirementReport,
} from '../types/risk';

export const STALE_REQUIREMENT_RULE_ID = 'stale-requirement';
export const STALE_PAGE_AGE_DAYS = 90;
export const STALE_REQUIREMENT_DEDUCTION = 5;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function validIsoMs(value: unknown): number | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function issueUpdatedIso(issue: ReleaseIssue): string | undefined {
  if (issue.jiraContext?.recentActivity.state === 'available') {
    return issue.jiraContext.recentActivity.value.updatedAt;
  }
  return issue.updatedAt;
}

function issueEvidenceMap(issues: readonly ReleaseIssue[]): Map<string, ReleaseIssue> {
  return new Map(issues.map((issue) => [issue.id, issue]));
}

function uniqueReferencedPageIds(
  issues: readonly ReleaseIssue[],
): { pageId: string; url: string }[] {
  const seen = new Map<string, { pageId: string; url: string }>();
  for (const issue of issues) {
    if (issue.descriptionReferences.state !== 'available') continue;
    for (const ref of issue.descriptionReferences.references) {
      if (!seen.has(ref.pageId)) {
        seen.set(ref.pageId, { pageId: ref.pageId, url: ref.url });
      }
    }
  }
  return [...seen.values()];
}

function synthesizeFromPages(context: ReleaseContext): AggregatedConfluencePageState[] {
  const states: AggregatedConfluencePageState[] = [];
  for (const page of context.pages) {
    const primaryEvidence = page.evidence[0];
    states.push({
      state: 'collected',
      pageId: page.id,
      url: primaryEvidence?.url ?? `/wiki/pages/viewpage.action?pageId=${page.id}`,
      referencedBy: [],
      collectedAt: primaryEvidence?.collectedAt ?? context.collectionWindow.lastCollectedAt,
      data: {
        title: page.title
          ? { state: 'available', value: page.title }
          : { state: 'unavailable', reason: 'missing' },
        version:
          Number.isSafeInteger(page.version) && page.version > 0
            ? { state: 'available', value: page.version }
            : { state: 'unavailable', reason: 'missing' },
        ownerId: page.ownerId,
        modifiedAt: page.modifiedAt,
        content:
          page.content.state === 'available'
            ? { state: 'available', text: page.content.value, reasons: [] }
            : { state: 'unavailable', reason: page.content.reason },
        classification: 'unverified',
      },
      labels:
        page.labels.state === 'available'
          ? {
              state: 'available',
              items: page.labels.value,
              evidence: [],
              coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-labels' },
              reasons: [],
            }
          : { state: 'not-requested' },
      versions: { state: 'not-requested' },
    });
  }
  return states;
}

function notCollectedReason(
  reason: Extract<AggregatedConfluencePageState, { state: 'not-collected' }>['reason'],
): string {
  switch (reason) {
    case 'limit-reached':
      return 'Page was not collected because the per-release Confluence page cap was reached.';
    case 'not-connected':
      return 'Page was not collected because Confluence is not connected.';
    case 'authentication-required':
      return 'Page was not collected because Confluence user authentication is required.';
    case 'rate-limited':
      return 'Page was not collected because Confluence rate limits were reached.';
    case 'site-unavailable':
    case 'site-lookup-failed':
      return 'Page was not collected because trusted Jira site metadata was unavailable.';
  }
}

export function evaluateStaleRequirements(
  context: ReleaseContext,
  nowMs?: number,
): StaleRequirementReport {
  const confluence = context.sources.confluence;
  const referenced = uniqueReferencedPageIds(context.issues);

  if (!sourceHasData(confluence)) {
    const reason =
      confluence.state === 'denied'
        ? 'Confluence page access was denied for the current user.'
        : confluence.state === 'error'
          ? `Confluence retrieval failed (${confluence.code}).`
          : confluence.state === 'unavailable' && confluence.reason === 'not-connected'
            ? 'Confluence is not connected to this installation.'
            : 'Referenced Confluence page has not been collected yet.';
    const evaluations: StaleRequirementEvaluation[] = referenced.map((item) => ({
      pageId: item.pageId,
      outcome: 'not-evaluated',
      reason,
    }));
    return {
      evaluations,
      findings: [],
      evaluatedCount: 0,
      notEvaluatedCount: evaluations.length,
    };
  }

  const pageStates = confluence.data.pageStates ?? synthesizeFromPages(context);
  const referenceMs =
    nowMs !== undefined && Number.isFinite(nowMs)
      ? nowMs
      : validIsoMs(context.collectionWindow.lastCollectedAt);
  const issuesById = issueEvidenceMap(context.issues);
  const evaluations: StaleRequirementEvaluation[] = [];

  for (const entry of pageStates) {
    if (entry.state === 'not-collected') {
      evaluations.push({
        pageId: entry.pageId,
        outcome: 'not-evaluated',
        reason: notCollectedReason(entry.reason),
      });
      continue;
    }
    if (entry.state === 'denied') {
      evaluations.push({
        pageId: entry.pageId,
        outcome: 'not-evaluated',
        reason: 'Confluence page access was denied for the invoking user.',
      });
      continue;
    }
    if (entry.state !== 'collected') {
      evaluations.push({
        pageId: entry.pageId,
        outcome: 'not-evaluated',
        reason: `Confluence page retrieval failed or target was inaccessible (${entry.reason}).`,
      });
      continue;
    }

    const pageTitle =
      entry.data.title.state === 'available' ? entry.data.title.value : `Page ${entry.pageId}`;
    const version =
      entry.data.version.state === 'available' &&
      Number.isSafeInteger(entry.data.version.value) &&
      entry.data.version.value > 0
        ? entry.data.version.value
        : undefined;
    const modifiedIso =
      entry.data.modifiedAt.state === 'available' ? entry.data.modifiedAt.value : undefined;
    const modifiedMs = validIsoMs(modifiedIso);

    if (version === undefined || modifiedMs === undefined || modifiedIso === undefined) {
      evaluations.push({
        pageId: entry.pageId,
        pageTitle,
        outcome: 'not-evaluated',
        reason: 'Confluence page version or modification timestamp is unavailable.',
      });
      continue;
    }

    const doneChange = entry.referencedBy
      .map((ref) => issuesById.get(ref.issueId))
      .filter((issue): issue is ReleaseIssue => Boolean(issue))
      .map((issue) => ({ issue, updatedAt: issueUpdatedIso(issue) }))
      .find(({ issue, updatedAt }) => {
        if (issue.statusCategory !== 'done') return false;
        const issueMs = validIsoMs(updatedAt);
        return issueMs !== undefined && modifiedMs > issueMs;
      });

    if (referenceMs === undefined && !doneChange) {
      evaluations.push({
        pageId: entry.pageId,
        pageTitle,
        outcome: 'not-evaluated',
        reason: 'Assessment reference timestamp is unavailable to evaluate page age.',
      });
      continue;
    }

    const ageDays = referenceMs !== undefined ? (referenceMs - modifiedMs) / MS_PER_DAY : 0;
    const isTooOld = ageDays > STALE_PAGE_AGE_DAYS;

    if (!doneChange && !isTooOld) {
      evaluations.push({ pageId: entry.pageId, pageTitle, outcome: 'no-match' });
      continue;
    }

    const evidenceLinks: EvidenceLink[] = [
      {
        id: `confluence:${entry.pageId}`,
        source: 'confluence',
        type: 'confluence-page',
        label: pageTitle,
        objectKey: entry.pageId,
        url: entry.url,
        collectedAt: entry.collectedAt,
        sourceVersion: version,
      },
      ...entry.referencedBy.map((ref) => ({
        id: `jira:${ref.issueId}`,
        source: 'jira' as const,
        type: 'jira-issue' as const,
        label: ref.issueKey,
        objectKey: ref.issueKey,
        url: ref.issueUrl,
        collectedAt: ref.collectedAt,
      })),
    ];

    const reasons: string[] = [];
    if (doneChange) {
      reasons.push(
        `modified (${modifiedIso}) after Done issue ${doneChange.issue.key} was last updated (${doneChange.updatedAt})`,
      );
    }
    if (isTooOld) {
      reasons.push(
        `last modified ${Math.floor(ageDays)} days ago (${modifiedIso}), exceeding the ${STALE_PAGE_AGE_DAYS}-day freshness threshold`,
      );
    }

    const finding: RiskFinding = {
      id: `${STALE_REQUIREMENT_RULE_ID}:${entry.pageId}`,
      ruleId: STALE_REQUIREMENT_RULE_ID,
      type: 'stale-requirement',
      severity: 'medium',
      title: `Stale requirement page: ${pageTitle} (${entry.pageId})`,
      explanation: `Confluence page ${entry.pageId} (v${version}) was ${reasons.join(' and ')}.`,
      evidence: evidenceLinks,
      affectedObjects: [entry.pageId, ...entry.referencedBy.map((ref) => ref.issueKey)],
      recommendedAction: `Review Confluence page ${entry.pageId} ("${pageTitle}") with its owner to confirm release alignment.`,
      scoreImpact: STALE_REQUIREMENT_DEDUCTION,
      detectedAt: entry.collectedAt,
    };

    evaluations.push({ pageId: entry.pageId, pageTitle, outcome: 'match', finding });
  }

  const findings = evaluations.flatMap((item) => (item.outcome === 'match' ? [item.finding] : []));
  const notEvaluatedCount = evaluations.filter((item) => item.outcome === 'not-evaluated').length;

  return {
    evaluations,
    findings,
    evaluatedCount: evaluations.length - notEvaluatedCount,
    notEvaluatedCount,
  };
}
