import type { JiraResolution, ReleaseIssue } from '../types/release';
import type { JiraIssueLink } from '../types/jiraContext';
import type {
  BlockerEvaluation,
  BlockerReport,
  DetailedBlockerReport,
  LinkedBlockerEvaluation,
} from '../types/risk';

const RULE_ID = 'unresolved-release-blocker';
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

export function validCollectionTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) {
    return false;
  }
  const time = new Date(value);
  return (
    Number.isFinite(time.getTime()) &&
    time.toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z')
  );
}

export function expectedIssueUrl(key: string): string | undefined {
  try {
    return `/browse/${encodeURIComponent(key)}`;
  } catch {
    return undefined;
  }
}

export function hasValidIssueEvidence(issue: ReleaseIssue): boolean {
  if (!text(issue.id) || !text(issue.key) || !validCollectionTime(issue.collectedAt)) return false;
  const expectedUrl = expectedIssueUrl(issue.key);
  const evidence = issue.evidence;
  return Boolean(
    expectedUrl &&
    evidence?.source === 'jira' &&
    evidence.type === 'jira-issue' &&
    evidence.objectKey === issue.key &&
    evidence.url === expectedUrl,
  );
}

function validResolution(
  resolution: ReleaseIssue['resolution'] | undefined,
): { ok: true; value: JiraResolution | null } | { ok: false } {
  if (resolution?.state !== 'available') return { ok: false };
  const value = resolution.value;
  if (value === null) return { ok: true, value: null };
  if (
    !value ||
    typeof value !== 'object' ||
    !text(value.id) ||
    !/^[1-9]\d*$/.test(value.id) ||
    !text(value.name)
  ) {
    return { ok: false };
  }
  return { ok: true, value };
}

function evaluateLabelBlocker(issue: ReleaseIssue): BlockerEvaluation {
  const identity = { issueId: issue.id, issueKey: issue.key };
  const unavailable = (reason: string): BlockerEvaluation => ({
    ...identity,
    outcome: 'not-evaluated',
    reason,
  });
  if (!text(issue.id) || !text(issue.key))
    return unavailable('Issue identity unavailable or invalid.');
  if (!validCollectionTime(issue.collectedAt)) {
    return unavailable('Collection time unavailable or invalid.');
  }
  if (
    issue.labels?.state !== 'available' ||
    !Array.isArray(issue.labels.value) ||
    !Array.from(issue.labels.value).every(text)
  ) {
    return unavailable('Labels unavailable or invalid.');
  }
  // Resolution is unnecessary when known labels already exclude this exact label.
  if (!issue.labels.value.includes('release-blocker')) return { ...identity, outcome: 'no-match' };

  const resolution = validResolution(issue.resolution);
  if (!resolution.ok) {
    return unavailable('Resolution unavailable or invalid.');
  }
  if (resolution.value !== null) {
    return { ...identity, outcome: 'no-match' };
  }

  if (!hasValidIssueEvidence(issue)) {
    return unavailable('Issue evidence link unavailable or invalid.');
  }
  return {
    ...identity,
    outcome: 'match',
    finding: {
      ...identity,
      id: `${RULE_ID}:${issue.id}`,
      ruleId: RULE_ID,
      matchKind: 'label',
      severity: 'critical',
      title: `Unresolved release blocker: ${issue.key}`,
      explanation: `${issue.key} has the exact label "release-blocker" and an explicitly null Jira resolution in the collected evidence.`,
      recommendedAction: `Investigate and resolve ${issue.key}, or ask the release owner to confirm whether its release-blocker label is still appropriate.`,
      evidence: { ...issue.evidence },
      collectedAt: issue.collectedAt,
    },
  };
}

function isInwardBlockerLink(link: JiraIssueLink): boolean {
  return (
    link.direction === 'inward' &&
    link.relationship.trim().toLowerCase() === 'is blocked by' &&
    link.type.inward.trim().toLowerCase() === 'is blocked by'
  );
}

function isOutwardBlockerLink(link: JiraIssueLink): boolean {
  return (
    link.direction === 'outward' &&
    link.relationship.trim().toLowerCase() === 'blocks' &&
    link.type.outward.trim().toLowerCase() === 'blocks'
  );
}

function evaluateLinkPair(
  blocked: ReleaseIssue,
  blocker: ReleaseIssue,
  link: JiraIssueLink,
): LinkedBlockerEvaluation {
  const base = {
    issueId: blocked.id,
    issueKey: blocked.key,
    targetIssueId: blocker.id,
    targetIssueKey: blocker.key,
    linkId: link.id,
  };
  if (!hasValidIssueEvidence(blocked)) {
    return {
      ...base,
      outcome: 'not-evaluated',
      reason: `Blocked issue ${blocked.key || blocked.id} identity or evidence is unavailable or invalid.`,
    };
  }
  if (!text(blocker.id) || !text(blocker.key)) {
    return {
      ...base,
      outcome: 'not-evaluated',
      reason: 'Linked blocker identity is unavailable or invalid.',
    };
  }
  if (!text(blocker.status) || blocker.status === 'Status unavailable') {
    return {
      ...base,
      outcome: 'not-evaluated',
      reason: `Linked blocker ${blocker.key} status is unavailable.`,
    };
  }
  const resolution = validResolution(blocker.resolution);
  if (!resolution.ok) {
    return {
      ...base,
      outcome: 'not-evaluated',
      reason: `Linked blocker ${blocker.key} resolution is unavailable or invalid.`,
    };
  }
  if (resolution.value !== null) {
    return { ...base, outcome: 'no-match' };
  }
  if (!hasValidIssueEvidence(blocker)) {
    return {
      ...base,
      outcome: 'not-evaluated',
      reason: `Linked blocker ${blocker.key} evidence link or collection time is unavailable or invalid.`,
    };
  }
  return {
    ...base,
    outcome: 'match',
    finding: {
      id: `unresolved-linked-blocker:${blocked.id}:${blocker.id}`,
      ruleId: RULE_ID,
      matchKind: 'linked-issue',
      issueId: blocked.id,
      issueKey: blocked.key,
      blockerIssueId: blocker.id,
      blockerIssueKey: blocker.key,
      severity: 'critical',
      title: `Unresolved linked blocker: ${blocker.key} blocks ${blocked.key}`,
      explanation: `${blocked.key} has an explicit "${link.relationship}" link with ${blocker.key}, which has status "${blocker.status}" and an explicitly null Jira resolution in the collected release context.`,
      recommendedAction: `Resolve ${blocker.key} (${blocker.status}) or review its blocking link to ${blocked.key} with the release owner.`,
      evidence: { ...blocker.evidence },
      relatedEvidence: [{ ...blocked.evidence }, { ...blocker.evidence }],
      collectedAt: blocker.collectedAt,
    },
  };
}

function evaluateLinkedBlockers(
  unique: ReadonlyMap<string, ReleaseIssue>,
): LinkedBlockerEvaluation[] {
  const evaluations: LinkedBlockerEvaluation[] = [];
  const seenPairs = new Set<string>();

  for (const issue of unique.values()) {
    const issueId = issue.id;
    const issueKey = issue.key;
    const links = issue.jiraContext?.links;
    if (!links || links.state === 'unavailable') {
      evaluations.push({
        issueId,
        issueKey,
        outcome: 'not-evaluated',
        reason: 'Issue link evidence unavailable.',
      });
      continue;
    }
    if (links.state === 'partial') {
      evaluations.push({
        issueId,
        issueKey,
        outcome: 'not-evaluated',
        reason:
          links.omitted > 0
            ? `Some issue links could not be inspected (${links.omitted} omitted).`
            : 'Issue link evidence is partial.',
      });
    }
    for (const link of links.items) {
      if (isInwardBlockerLink(link)) {
        const blocker = unique.get(link.target.id);
        if (!blocker) {
          evaluations.push({
            issueId,
            issueKey,
            targetIssueId: link.target.id,
            targetIssueKey: link.target.key,
            linkId: link.id,
            outcome: 'not-evaluated',
            reason: `Linked blocker ${link.target.key || link.target.id} is outside the collected release context.`,
          });
          continue;
        }
        const pairKey = `${issue.id}:${blocker.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        evaluations.push(evaluateLinkPair(issue, blocker, link));
      } else if (isOutwardBlockerLink(link)) {
        const blocked = unique.get(link.target.id);
        if (!blocked) continue;
        const pairKey = `${blocked.id}:${issue.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);
        evaluations.push(evaluateLinkPair(blocked, issue, link));
      }
    }
  }
  return evaluations;
}

/** Evaluates both exact release-blocker labels and explicit blocking links within collected context. */
export function evaluateOpenBlockersDetailed(
  issues: readonly ReleaseIssue[],
): DetailedBlockerReport {
  const unique = new Map(issues.map((issue) => [issue.id, issue]));
  const evaluations = [...unique.values()].map(evaluateLabelBlocker);
  const labelFindings = evaluations.flatMap((result) =>
    result.outcome === 'match' ? [result.finding] : [],
  );
  const notEvaluatedCount = evaluations.filter(
    (result) => result.outcome === 'not-evaluated',
  ).length;

  const linkedEvaluations = evaluateLinkedBlockers(unique);
  const linkedFindings = linkedEvaluations.flatMap((result) =>
    result.outcome === 'match' ? [result.finding] : [],
  );
  const linkedNotEvaluatedCount = linkedEvaluations.filter(
    (result) => result.outcome === 'not-evaluated',
  ).length;

  return {
    evaluations,
    findings: [...labelFindings, ...linkedFindings],
    evaluatedCount: evaluations.length - notEvaluatedCount,
    notEvaluatedCount,
    linkedEvaluations,
    linkedFindings,
    linkedEvaluatedCount: linkedEvaluations.length - linkedNotEvaluatedCount,
    linkedNotEvaluatedCount,
  };
}

/** Later duplicate IDs replace earlier observations, matching context pagination. */
export function evaluateOpenBlockers(issues: readonly ReleaseIssue[]): BlockerReport {
  const detailed = evaluateOpenBlockersDetailed(issues);
  return {
    evaluations: detailed.evaluations,
    findings: detailed.findings,
    evaluatedCount: detailed.evaluatedCount,
    notEvaluatedCount: detailed.notEvaluatedCount,
  };
}
