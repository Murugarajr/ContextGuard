import type { ConfluenceContext, GraphContext, ReleaseContext } from '../types/context';
import type { EvidenceLink } from '../types/evidence';
import type {
  BlockerFinding,
  NotEvaluatedItem,
  ReleaseRiskReport,
  RiskFinding,
  RuleEvaluationSummary,
  SuppressedFinding,
  UnavailableSourceNote,
} from '../types/risk';
import { readFromJiraCount } from '../context/dependencySource';
import { sourceHasData } from '../context/releaseContext';
import { DEPENDENCY_READINESS_RULE_ID, evaluateDependencyReadiness } from './dependencyReadiness';
import {
  DECISION_CHANGED_AFTER_WORK_RULE_ID,
  DECISION_DRIFT_RULE_ID,
  evaluateDecisionDrift,
} from '../drift/decisionDrift';
import { evaluateMissingAcceptanceCriteria, MISSING_AC_RULE_ID } from './missingAcceptanceCriteria';
import { evaluateOpenBlockersDetailed } from './openBlockers';
import { evaluateStaleRequirements, STALE_REQUIREMENT_RULE_ID } from './staleRequirements';
import { calculateConfidenceScore } from './scoring';

export const CRITICAL_BLOCKER_DEDUCTION = 25;

function toEvidenceLinks(finding: BlockerFinding): EvidenceLink[] {
  const rawList = finding.relatedEvidence?.length ? finding.relatedEvidence : [finding.evidence];
  const seen = new Set<string>();
  const links: EvidenceLink[] = [];
  for (const item of rawList) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    links.push({
      id: `jira:${item.objectKey}`,
      source: 'jira',
      type: 'jira-issue',
      label: item.objectKey,
      objectKey: item.objectKey,
      url: item.url,
      collectedAt: finding.collectedAt,
    });
  }
  return links;
}

function blockerToRiskFinding(finding: BlockerFinding): RiskFinding {
  const affectedObjects =
    finding.blockerIssueKey && finding.blockerIssueKey !== finding.issueKey
      ? [finding.issueKey, finding.blockerIssueKey]
      : [finding.issueKey];
  return {
    id: finding.id,
    ruleId: finding.ruleId,
    type: 'blocker',
    severity: finding.severity,
    title: finding.title,
    explanation: finding.explanation,
    evidence: toEvidenceLinks(finding),
    affectedObjects,
    recommendedAction: finding.recommendedAction,
    scoreImpact: CRITICAL_BLOCKER_DEDUCTION,
    detectedAt: finding.collectedAt,
  };
}

function confluencePartialMessage(data: ConfluenceContext): string {
  const states = data.pageStates ?? [];
  const collected =
    states.length > 0
      ? states.filter((entry) => entry.state === 'collected').length
      : data.pages.length;
  const failedOrUnavailable = states.filter(
    (entry) =>
      entry.state === 'unavailable' || entry.state === 'denied' || entry.state === 'failed',
  ).length;
  const capped =
    data.cappedCount ??
    states.filter((entry) => entry.state === 'not-collected' && entry.reason === 'limit-reached')
      .length;
  const notRequested = states.filter(
    (entry) => entry.state === 'not-collected' && entry.reason !== 'limit-reached',
  ).length;
  const attempted = data.fetchedCount ?? collected + failedOrUnavailable;
  const pages = (count: number) => (count === 1 ? 'page' : 'pages');

  const parts: string[] = [];
  if (failedOrUnavailable > 0 && attempted > 0) {
    parts.push(
      `Only ${collected} of ${attempted} attempted Confluence ${pages(attempted)} were collected (${failedOrUnavailable} failed or unavailable)`,
    );
  } else if (capped > 0 && attempted > 0) {
    parts.push(
      `Collected all ${collected} attempted Confluence ${pages(attempted)} within the cap`,
    );
  } else if (notRequested > 0 && attempted > 0) {
    parts.push(`Collected ${collected} of ${attempted} attempted Confluence ${pages(attempted)}`);
  }

  if (capped > 0) {
    parts.push(`${capped} additional referenced ${pages(capped)} exceeded the cap`);
  }
  if (notRequested > 0) {
    parts.push(`${notRequested} referenced ${pages(notRequested)} could not be requested`);
  }

  if (parts.length > 0) {
    return `${parts.join('; ')}.`;
  }
  return 'Confluence release aggregation is partial; some referenced pages or descriptions could not be fully collected.';
}

function teamworkGraphPartialMessage(data: GraphContext): string {
  const states = data.dependencyStates ?? [];
  const sourceFailures = data.sourceFailures ?? [];
  const collected = states.filter((entry) => entry.state === 'collected').length;
  const failedOrOmitted = states.filter(
    (entry) =>
      entry.state === 'unavailable' || entry.state === 'denied' || entry.state === 'failed',
  ).length;
  const capped =
    data.cappedCount ??
    states.filter((entry) => entry.state === 'not-collected' && entry.reason === 'limit-reached')
      .length;
  const notRequested = states.filter(
    (entry) => entry.state === 'not-collected' && entry.reason !== 'limit-reached',
  ).length;
  const deps = (count: number) => (count === 1 ? 'dependency' : 'dependencies');

  const parts: string[] = [];
  if (sourceFailures.length > 0) {
    const labels = sourceFailures.map((item) => `${item.issueKey} (${item.reason})`).join(', ');
    parts.push(`Teamwork Graph query failed for ${labels}`);
  }
  const fromJira = readFromJiraCount(states);
  if (fromJira > 0) {
    parts.push(
      `${fromJira} ${deps(fromJira)} ${fromJira === 1 ? 'was' : 'were'} read from Jira issue links instead`,
    );
  }
  if (failedOrOmitted > 0) {
    const attemptedTotal = collected + failedOrOmitted;
    parts.push(
      `Only ${collected} of ${attemptedTotal} attempted cross-release ${deps(attemptedTotal)} were resolved (${failedOrOmitted} omitted or failed)`,
    );
  } else if (capped > 0 && collected > 0) {
    parts.push(`Collected ${collected} cross-release ${deps(collected)} within the cap`);
  }
  if ((data.partialErrorCount ?? 0) > 0) {
    parts.push('partial GraphQL field errors occurred on edge results');
  }

  if (capped > 0) {
    parts.push(`${capped} additional ${deps(capped)} exceeded the cap`);
  }
  if (notRequested > 0) {
    parts.push(`${notRequested} hinted ${deps(notRequested)} could not be collected`);
  }
  const unchecked = data.uncheckedIssueCount ?? 0;
  if (unchecked > 0) {
    parts.push(
      `Dependencies of ${unchecked} release ${unchecked === 1 ? 'issue' : 'issues'} were not fully read`,
    );
  }
  if (data.jiraHasMore) {
    parts.push('more Jira release pages remain uninspected');
  }

  if (parts.length > 0) {
    return `${parts.join('; ')}.`;
  }
  return 'Teamwork Graph dependency collection is partial; some dependencies could not be resolved.';
}

function collectUnavailableSources(context: ReleaseContext): UnavailableSourceNote[] {
  const notes: UnavailableSourceNote[] = [];
  const { sources, coverage } = context;

  if (!sourceHasData(sources.jira)) {
    notes.push({
      source: 'jira',
      label: 'Jira release issues',
      state:
        sources.jira.state === 'denied' || sources.jira.state === 'error'
          ? sources.jira.state
          : 'unavailable',
      message: 'Jira release issue data is unavailable.',
    });
  } else if (coverage.hasMore || !coverage.startedFromFirstPage) {
    notes.push({
      source: 'jira',
      label: 'Jira release issues',
      state: 'partial',
      message:
        'Only retrieved visible Jira issue pages were evaluated; remaining pages and inaccessible issues are outside this assessment.',
    });
  }

  if (context.issues.length === 0) {
    notes.push({
      source: 'release',
      label: 'Release scope',
      state: 'empty',
      message: 'No visible Jira issues were available to evaluate.',
    });
  }

  if (!sourceHasData(sources.confluence)) {
    notes.push({
      source: 'confluence',
      label: 'Confluence',
      state:
        sources.confluence.state === 'denied' || sources.confluence.state === 'error'
          ? sources.confluence.state
          : 'unavailable',
      message:
        sources.confluence.state === 'denied'
          ? 'Confluence access was denied for the current user.'
          : sources.confluence.state === 'error'
            ? `Confluence release aggregation failed (${sources.confluence.code}).`
            : 'Confluence pages and requirement/decision history are not collected in the release-wide risk check.',
    });
  } else if (sources.confluence.state === 'partial') {
    notes.push({
      source: 'confluence',
      label: 'Confluence',
      state: 'partial',
      message: confluencePartialMessage(sources.confluence.data),
    });
  }

  if (!sourceHasData(sources.bitbucket)) {
    notes.push({
      source: 'bitbucket',
      label: 'Bitbucket',
      state:
        sources.bitbucket.state === 'denied' || sources.bitbucket.state === 'error'
          ? sources.bitbucket.state
          : 'unavailable',
      message:
        'Bitbucket pull requests are not connected; unreviewed pull request checks could not run.',
    });
  }

  if (!sourceHasData(sources.teamworkGraph)) {
    notes.push({
      source: 'teamworkGraph',
      label: 'Teamwork Graph',
      state:
        sources.teamworkGraph.state === 'denied' || sources.teamworkGraph.state === 'error'
          ? sources.teamworkGraph.state
          : 'unavailable',
      message:
        sources.teamworkGraph.state === 'denied'
          ? 'Teamwork Graph access was denied for the current user.'
          : sources.teamworkGraph.state === 'error'
            ? `Teamwork Graph dependency collection failed (${sources.teamworkGraph.code}).`
            : sources.teamworkGraph.state === 'unavailable' &&
                sources.teamworkGraph.reason === 'not-requested'
              ? 'Teamwork Graph dependencies have not been collected for this release yet.'
              : 'Teamwork Graph dependencies have not been collected yet; cross-release dependency checks could not run.',
    });
  } else if (sources.teamworkGraph.state === 'partial') {
    notes.push({
      source: 'teamworkGraph',
      label: 'Teamwork Graph',
      state: 'partial',
      message: teamworkGraphPartialMessage(sources.teamworkGraph.data),
    });
  }

  return notes;
}

/** Runs all available deterministic Jira, Confluence, and Teamwork Graph risk rules over a ReleaseContext. */
export function evaluateReleaseRisk(context: ReleaseContext): ReleaseRiskReport {
  const blockerReport = evaluateOpenBlockersDetailed(context.issues);
  const criteriaReport = evaluateMissingAcceptanceCriteria(context.issues);
  const staleReport = evaluateStaleRequirements(context);
  const dependencyReport = evaluateDependencyReadiness(context);
  const driftReport = evaluateDecisionDrift(context);

  const suppressedStaleFindingIds = new Set(
    driftReport.suppressedStalePageIds.map((pageId) => `${STALE_REQUIREMENT_RULE_ID}:${pageId}`),
  );
  const activeStaleFindings = staleReport.findings.filter(
    (finding) => !suppressedStaleFindingIds.has(finding.id),
  );
  // Disclosure only: the suppressed stale matches and the drift finding that covers each page.
  // Scoring above uses `activeStaleFindings` and is unaffected.
  const suppressedFindings: SuppressedFinding[] = staleReport.evaluations.flatMap((evaluation) => {
    if (evaluation.outcome !== 'match' || !suppressedStaleFindingIds.has(evaluation.finding.id)) {
      return [];
    }
    const stronger = driftReport.findings.find(
      (finding) => finding.id === `${DECISION_CHANGED_AFTER_WORK_RULE_ID}:${evaluation.pageId}`,
    );
    if (!stronger) return [];
    return [
      {
        finding: evaluation.finding,
        pageId: evaluation.pageId,
        ...(evaluation.pageTitle ? { pageTitle: evaluation.pageTitle } : {}),
        suppressedBy: {
          id: stronger.id,
          ruleId: stronger.ruleId,
          title: stronger.title,
          scoreImpact: stronger.scoreImpact,
        },
      },
    ];
  });

  const rawFindings: RiskFinding[] = [
    ...blockerReport.findings.map(blockerToRiskFinding),
    ...criteriaReport.findings,
    ...activeStaleFindings,
    ...dependencyReport.findings,
    ...driftReport.findings,
  ];
  const findings = [...new Map(rawFindings.map((finding) => [finding.id, finding])).values()];

  const score = calculateConfidenceScore(findings);

  const teamworkGraphCollected = sourceHasData(context.sources.teamworkGraph);
  const dependencyIdsHandledByGraph = teamworkGraphCollected
    ? new Set(dependencyReport.evaluations.map((item) => item.targetIssueId))
    : new Set<string>();

  const notEvaluatedItems: NotEvaluatedItem[] = [];
  for (const evaluation of blockerReport.evaluations) {
    if (evaluation.outcome === 'not-evaluated') {
      notEvaluatedItems.push({
        ruleId: 'unresolved-release-blocker',
        scope: evaluation.issueKey || evaluation.issueId || 'Unknown issue',
        reason: evaluation.reason,
      });
    }
  }
  for (const evaluation of blockerReport.linkedEvaluations) {
    if (evaluation.outcome === 'not-evaluated') {
      if (evaluation.targetIssueId && dependencyIdsHandledByGraph.has(evaluation.targetIssueId)) {
        continue;
      }
      const target = evaluation.targetIssueKey ?? evaluation.targetIssueId;
      notEvaluatedItems.push({
        ruleId: 'unresolved-linked-blocker',
        scope: target ? `${evaluation.issueKey} -> ${target}` : evaluation.issueKey,
        reason: evaluation.reason,
      });
    }
  }
  for (const evaluation of criteriaReport.evaluations) {
    if (evaluation.outcome === 'not-evaluated') {
      notEvaluatedItems.push({
        ruleId: MISSING_AC_RULE_ID,
        scope: evaluation.issueKey || evaluation.issueId || 'Unknown issue',
        reason: evaluation.reason,
      });
    }
  }
  for (const evaluation of staleReport.evaluations) {
    if (evaluation.outcome === 'not-evaluated') {
      notEvaluatedItems.push({
        ruleId: STALE_REQUIREMENT_RULE_ID,
        scope: evaluation.pageTitle
          ? `${evaluation.pageTitle} (${evaluation.pageId})`
          : `Confluence page ${evaluation.pageId}`,
        reason: evaluation.reason,
      });
    }
  }
  for (const evaluation of driftReport.evaluations) {
    if (evaluation.outcome === 'not-evaluated') {
      notEvaluatedItems.push({
        ruleId: DECISION_DRIFT_RULE_ID,
        scope: evaluation.targetLabel
          ? `${evaluation.targetLabel} (${evaluation.targetId})`
          : evaluation.ruleId === 'done-work-unready-dependency'
            ? `Dependency ${evaluation.targetId}`
            : `Confluence page ${evaluation.targetId}`,
        reason: evaluation.reason,
        ...(evaluation.basis ? { basis: evaluation.basis, targetId: evaluation.targetId } : {}),
      });
    }
  }
  if (
    teamworkGraphCollected ||
    context.sources.teamworkGraph.state === 'denied' ||
    context.sources.teamworkGraph.state === 'error'
  ) {
    for (const evaluation of dependencyReport.evaluations) {
      if (evaluation.outcome === 'not-evaluated') {
        notEvaluatedItems.push({
          ruleId: DEPENDENCY_READINESS_RULE_ID,
          scope: evaluation.targetKey
            ? `${evaluation.targetKey} (${evaluation.targetIssueId})`
            : `Dependency ${evaluation.targetIssueId}`,
          reason: evaluation.reason,
        });
      }
    }
  }

  const labelFindingCount = blockerReport.evaluations.filter((e) => e.outcome === 'match').length;
  const ruleSummaries: RuleEvaluationSummary[] = [
    {
      ruleId: 'unresolved-release-blocker',
      label: 'Open release blockers (label)',
      evaluatedCount: blockerReport.evaluatedCount,
      notEvaluatedCount: blockerReport.notEvaluatedCount,
      findingCount: labelFindingCount,
    },
    {
      ruleId: 'unresolved-linked-blocker',
      label: 'Open release blockers (Jira links)',
      evaluatedCount: blockerReport.linkedEvaluatedCount,
      notEvaluatedCount: blockerReport.linkedNotEvaluatedCount,
      findingCount: blockerReport.linkedFindings.length,
    },
    {
      ruleId: MISSING_AC_RULE_ID,
      label: 'Missing or short acceptance criteria',
      evaluatedCount: criteriaReport.evaluatedCount,
      notEvaluatedCount: criteriaReport.notEvaluatedCount,
      findingCount: criteriaReport.findings.length,
    },
    {
      ruleId: STALE_REQUIREMENT_RULE_ID,
      label: 'Stale requirement pages',
      evaluatedCount: staleReport.evaluatedCount,
      notEvaluatedCount: staleReport.notEvaluatedCount,
      findingCount: activeStaleFindings.length,
    },
    {
      ruleId: DEPENDENCY_READINESS_RULE_ID,
      label: 'Dependency readiness',
      evaluatedCount: dependencyReport.evaluatedCount,
      notEvaluatedCount: dependencyReport.notEvaluatedCount,
      findingCount: dependencyReport.findings.length,
    },
    {
      ruleId: DECISION_DRIFT_RULE_ID,
      label: 'Decision drift',
      evaluatedCount: driftReport.evaluatedCount,
      notEvaluatedCount: driftReport.notEvaluatedCount,
      findingCount: driftReport.findings.length,
    },
  ];

  const unavailableSources = collectUnavailableSources(context);

  return {
    ...score,
    findings,
    ruleSummaries,
    notEvaluatedItems,
    unavailableSources,
    isPartialAssessment: notEvaluatedItems.length > 0 || unavailableSources.length > 0,
    assessedAt: context.collectionWindow.lastCollectedAt,
    driftEvaluations: driftReport.evaluations,
    suppressedFindings,
  };
}
