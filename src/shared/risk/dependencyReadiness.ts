import { sourceHasData } from '../context/releaseContext';
import type { ReleaseContext } from '../types/context';
import type { AggregatedDependencyState } from '../types/dependency';
import type { EvidenceLink } from '../types/evidence';
import type { ReleaseIssue } from '../types/release';
import type {
  DependencyReadinessEvaluation,
  DependencyReadinessReport,
  RiskFinding,
} from '../types/risk';

export const DEPENDENCY_READINESS_RULE_ID = 'dependency-not-ready';
export const DEPENDENCY_NOT_READY_DEDUCTION = 20;

const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

function validIso(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return false;
  return Number.isFinite(Date.parse(value));
}

function externalHintIds(issues: readonly ReleaseIssue[]): Map<string, string | undefined> {
  const inReleaseIds = new Set(issues.map((issue) => issue.id));
  const hints = new Map<string, string | undefined>();
  for (const issue of issues) {
    const links = issue.jiraContext?.links;
    if (!links || links.state === 'unavailable') continue;
    for (const link of links.items) {
      if (
        link.direction !== 'inward' ||
        link.relationship.trim().toLowerCase() !== 'is blocked by' ||
        link.type.inward.trim().toLowerCase() !== 'is blocked by'
      ) {
        continue;
      }
      if (!inReleaseIds.has(link.target.id) && !hints.has(link.target.id)) {
        hints.set(link.target.id, link.target.key);
      }
    }
  }
  return hints;
}

function notCollectedReason(
  entry: Extract<AggregatedDependencyState, { state: 'not-collected' }>,
): string {
  switch (entry.reason) {
    case 'limit-reached':
      return 'Dependency was not collected because the per-release Teamwork Graph cap was reached.';
    case 'authentication-required':
      return 'Dependency was not collected because Teamwork Graph user authentication is required.';
    case 'access-denied':
      return 'Dependency was not collected because Teamwork Graph access was denied.';
    case 'rate-limited':
      return 'Dependency was not collected because Teamwork Graph rate limits were reached.';
    case 'source-query-failed': {
      const sources = entry.referencedBy.map((ref) => ref.issueKey).join(', ');
      const detail = entry.sourceFailureReason ? ` (${entry.sourceFailureReason})` : '';
      return sources
        ? `Source release issue ${sources} failed Teamwork Graph query${detail}; dependency was not collected.`
        : `Source release issue Teamwork Graph query failed${detail}; dependency was not collected.`;
    }
  }
}

function synthesizeFromDependencies(context: ReleaseContext): AggregatedDependencyState[] {
  const inReleaseIds = new Set(context.issues.map((issue) => issue.id));
  const states: AggregatedDependencyState[] = [];
  for (const dep of context.dependencies) {
    if (inReleaseIds.has(dep.id)) continue;
    const primary = dep.evidence[0];
    const sourceRefs = context.relationships
      .filter((rel) => rel.targetId === dep.id)
      .map((rel) => {
        const issue = context.issues.find((item) => item.id === rel.sourceId);
        return issue
          ? {
              issueId: issue.id,
              issueKey: issue.key,
              issueUrl: issue.url,
              collectedAt: issue.collectedAt,
            }
          : undefined;
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));
    const key = primary?.objectKey ?? dep.id;
    states.push({
      state: 'collected',
      targetIssueId: dep.id,
      targetAri: primary?.id.replace(/^teamworkGraph:/, '') ?? dep.id,
      targetKey: key,
      summary: '',
      title: dep.title,
      webUrl: primary?.url ?? `/browse/${encodeURIComponent(key)}`,
      relationshipBasis: 'BLOCKED_BY',
      readiness: dep.readiness.state === 'available' ? dep.readiness.value : 'unavailable',
      readinessReason:
        dep.readiness.state === 'unavailable' && dep.readiness.reason === 'malformed'
          ? 'malformed'
          : 'missing',
      referencedBy: sourceRefs,
      collectedAt: primary?.collectedAt ?? context.collectionWindow.lastCollectedAt,
    });
  }
  return states;
}

/**
 * Evaluates cross-release / graph-discovered blocking dependencies without duplicating
 * in-release blockers handled by openBlockers.
 */
export function evaluateDependencyReadiness(context: ReleaseContext): DependencyReadinessReport {
  const inReleaseIds = new Set(context.issues.map((issue) => issue.id));
  const graph = context.sources.teamworkGraph;
  const hints = externalHintIds(context.issues);

  if (!sourceHasData(graph)) {
    const reason =
      graph.state === 'denied'
        ? 'Teamwork Graph access was denied for the current user.'
        : graph.state === 'error'
          ? `Teamwork Graph retrieval failed (${graph.code}).`
          : graph.state === 'unavailable' && graph.reason === 'access-not-approved'
            ? 'Teamwork Graph is not approved or dependency readiness has not been collected yet.'
            : 'Dependency readiness has not been collected from Teamwork Graph yet.';

    const evaluations: DependencyReadinessEvaluation[] = [...hints.entries()].map(
      ([targetIssueId, targetKey]) => ({
        targetIssueId,
        ...(targetKey ? { targetKey } : {}),
        outcome: 'not-evaluated' as const,
        reason,
      }),
    );
    return {
      evaluations,
      findings: [],
      evaluatedCount: 0,
      notEvaluatedCount: evaluations.length,
    };
  }

  const states = graph.data.dependencyStates ?? synthesizeFromDependencies(context);
  const evaluations: DependencyReadinessEvaluation[] = [];
  const seenTargets = new Set<string>();

  for (const entry of states) {
    if (inReleaseIds.has(entry.targetIssueId) || seenTargets.has(entry.targetIssueId)) continue;
    seenTargets.add(entry.targetIssueId);

    if (entry.state === 'not-collected') {
      evaluations.push({
        targetIssueId: entry.targetIssueId,
        targetKey: entry.targetKey,
        outcome: 'not-evaluated',
        reason: notCollectedReason(entry),
      });
      continue;
    }
    if (entry.state === 'denied') {
      evaluations.push({
        targetIssueId: entry.targetIssueId,
        targetKey: entry.targetKey,
        outcome: 'not-evaluated',
        reason: 'Teamwork Graph access was denied for this dependency.',
      });
      continue;
    }
    if (entry.state !== 'collected') {
      evaluations.push({
        targetIssueId: entry.targetIssueId,
        targetKey: entry.targetKey,
        outcome: 'not-evaluated',
        reason:
          entry.reason === 'omitted-or-inaccessible'
            ? 'Linked dependency target was omitted by Teamwork Graph or is inaccessible to the current user.'
            : `Teamwork Graph dependency retrieval failed (${entry.reason}).`,
      });
      continue;
    }

    if (
      !text(entry.targetIssueId) ||
      !text(entry.targetKey) ||
      !text(entry.webUrl) ||
      !validIso(entry.collectedAt)
    ) {
      evaluations.push({
        targetIssueId: entry.targetIssueId,
        targetKey: entry.targetKey,
        outcome: 'not-evaluated',
        reason: 'Dependency identity, evidence link, or collection time is unavailable.',
      });
      continue;
    }

    if (entry.readiness === 'unavailable') {
      evaluations.push({
        targetIssueId: entry.targetIssueId,
        targetKey: entry.targetKey,
        outcome: 'not-evaluated',
        reason: 'Dependency completion status is unavailable or ambiguous in Teamwork Graph.',
      });
      continue;
    }

    if (entry.readiness === 'ready') {
      evaluations.push({
        targetIssueId: entry.targetIssueId,
        targetKey: entry.targetKey,
        outcome: 'no-match',
      });
      continue;
    }

    const blockedKeys = entry.referencedBy.map((ref) => ref.issueKey).sort();
    const statusLabel = entry.statusName ?? entry.statusCategoryKey ?? 'incomplete';
    const evidenceLinks: EvidenceLink[] = [
      {
        id: `teamworkGraph:${entry.targetAri}`,
        source: 'teamwork-graph',
        type: 'dependency',
        label: entry.targetKey,
        objectKey: entry.targetKey,
        url: entry.webUrl,
        collectedAt: entry.collectedAt,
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

    const finding: RiskFinding = {
      id: `${DEPENDENCY_READINESS_RULE_ID}:${entry.targetIssueId}`,
      ruleId: DEPENDENCY_READINESS_RULE_ID,
      type: 'dependency',
      severity: 'critical',
      title: `Dependency not ready: ${entry.title}`,
      explanation: `${entry.targetKey} has Teamwork Graph status "${statusLabel}" (not done) via ${entry.relationshipBasis}${
        blockedKeys.length > 0 ? `, blocking ${blockedKeys.join(', ')}` : ''
      }.`,
      evidence: evidenceLinks,
      affectedObjects: [entry.targetKey, ...blockedKeys],
      recommendedAction: `Confirm readiness or resolution of ${entry.targetKey} with its owner before releasing.`,
      scoreImpact: DEPENDENCY_NOT_READY_DEDUCTION,
      detectedAt: entry.collectedAt,
    };

    evaluations.push({
      targetIssueId: entry.targetIssueId,
      targetKey: entry.targetKey,
      outcome: 'match',
      finding,
    });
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
