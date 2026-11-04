import type { ReleaseIssue } from '../types/release';
import type { BlockerEvaluation, BlockerReport } from '../types/risk';

const RULE_ID = 'unresolved-release-blocker';
const text = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

function validCollectionTime(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value)) {
    return false;
  }
  const time = new Date(value);
  return (
    Number.isFinite(time.getTime()) &&
    time.toISOString().replace('.000Z', 'Z') === value.replace('.000Z', 'Z')
  );
}

function issueUrl(key: string): string | undefined {
  try {
    return `/browse/${encodeURIComponent(key)}`;
  } catch {
    return undefined;
  }
}

function evaluate(issue: ReleaseIssue): BlockerEvaluation {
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

  if (issue.resolution?.state !== 'available') {
    return unavailable('Resolution unavailable or invalid.');
  }
  const resolution = issue.resolution.value;
  if (resolution !== null) {
    if (
      !resolution ||
      typeof resolution !== 'object' ||
      !text(resolution.id) ||
      !/^[1-9]\d*$/.test(resolution.id) ||
      !text(resolution.name)
    ) {
      return unavailable('Resolution unavailable or invalid.');
    }
    return { ...identity, outcome: 'no-match' };
  }

  const evidence = issue.evidence;
  const expectedUrl = issueUrl(issue.key);
  if (
    !expectedUrl ||
    evidence?.source !== 'jira' ||
    evidence.type !== 'jira-issue' ||
    evidence.objectKey !== issue.key ||
    evidence.url !== expectedUrl
  ) {
    return unavailable('Issue evidence link unavailable or invalid.');
  }
  return {
    ...identity,
    outcome: 'match',
    finding: {
      ...identity,
      id: `${RULE_ID}:${issue.id}`,
      ruleId: RULE_ID,
      severity: 'critical',
      title: `Unresolved release blocker: ${issue.key}`,
      explanation: `${issue.key} has the exact label "release-blocker" and an explicitly null Jira resolution in the collected evidence.`,
      recommendedAction: `Investigate and resolve ${issue.key}, or ask the release owner to confirm whether its release-blocker label is still appropriate.`,
      evidence: { ...evidence },
      collectedAt: issue.collectedAt,
    },
  };
}

/** Later duplicate IDs replace earlier observations, matching context pagination. */
export function evaluateOpenBlockers(issues: readonly ReleaseIssue[]): BlockerReport {
  const unique = new Map(issues.map((issue) => [issue.id, issue]));
  const evaluations = [...unique.values()].map(evaluate);
  const findings = evaluations.flatMap((result) =>
    result.outcome === 'match' ? [result.finding] : [],
  );
  const notEvaluatedCount = evaluations.filter(
    (result) => result.outcome === 'not-evaluated',
  ).length;
  return {
    evaluations,
    findings,
    evaluatedCount: evaluations.length - notEvaluatedCount,
    notEvaluatedCount,
  };
}
