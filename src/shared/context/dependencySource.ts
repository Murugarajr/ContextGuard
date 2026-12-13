import type { AggregatedDependencyState } from '../types/dependency';
import type { EvidenceLink } from '../types/evidence';

type CollectedDependency = Extract<AggregatedDependencyState, { state: 'collected' }>;

/** Names the source a dependency's status really came from. */
export const dependencySourceName = (entry: CollectedDependency): string =>
  entry.readFrom === 'jira-issue-link' ? 'Jira' : 'Teamwork Graph';

/** Evidence for the dependency itself, credited to the source that returned it. */
export function dependencyEvidence(entry: CollectedDependency): EvidenceLink {
  const shared = {
    label: entry.targetKey,
    objectKey: entry.targetKey,
    url: entry.webUrl,
    collectedAt: entry.collectedAt,
  };
  return entry.readFrom === 'jira-issue-link'
    ? { id: `jira:${entry.targetIssueId}`, source: 'jira', type: 'jira-issue', ...shared }
    : {
        id: `teamworkGraph:${entry.targetAri}`,
        source: 'teamwork-graph',
        type: 'dependency',
        ...shared,
      };
}

/** How many dependencies Jira's issue links supplied because Teamwork Graph failed. */
export const readFromJiraCount = (states: readonly AggregatedDependencyState[] = []): number =>
  states.filter((entry) => entry.state === 'collected' && entry.readFrom === 'jira-issue-link')
    .length;
