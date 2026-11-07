import type {
  ContextSources,
  ReleaseContext,
  SourceResult,
  Person,
  ContextRelationship,
} from '../types/context';
import type { ReleaseIssuesPage } from '../types/release';
import type { EvidenceLink } from '../types/evidence';

export function sourceHasData<T>(
  source: SourceResult<T>,
): source is Extract<SourceResult<T>, { data: T }> {
  return source.state === 'available' || source.state === 'partial';
}

/** Pure assembly over normalized observations; never fetches or authorizes another source. */
export function assembleReleaseContext(
  page: ReleaseIssuesPage,
  other: Partial<Omit<ContextSources, 'jira'>> = {},
): ReleaseContext {
  const sources: ContextSources = {
    jira: {
      state: page.coverage.hasMore || !page.coverage.startedFromFirstPage ? 'partial' : 'available',
      data: page,
      collectedAt: page.coverage.lastCollectedAt,
      coverage: { hasMore: page.coverage.hasMore, scope: page.coverage.scope },
    },
    confluence: other.confluence ?? { state: 'unavailable', reason: 'not-requested' },
    bitbucket: other.bitbucket ?? { state: 'unavailable', reason: 'not-connected' },
    teamworkGraph: other.teamworkGraph ?? { state: 'unavailable', reason: 'access-not-approved' },
  };
  const evidence: EvidenceLink[] = [];
  const people = new Map<string, Person>();
  const relationships = new Map<string, ContextRelationship>();
  // Caller-supplied merged page may still contain duplicates; later observations replace earlier.
  const issues = [...new Map(page.issues.map((issue) => [issue.id, issue])).values()];
  for (const issue of issues) {
    const source: EvidenceLink = {
      id: `jira:${issue.id}`,
      source: 'jira',
      type: 'jira-issue',
      label: issue.key,
      objectKey: issue.key,
      url: issue.evidence.url,
      collectedAt: issue.collectedAt,
    };
    evidence.push(source);
    const context = issue.jiraContext;
    if (context?.participants.state !== 'unavailable' && context?.participants) {
      for (const [index, person] of context.participants.items.entries()) {
        const id = person.accountId
          ? `account:${person.accountId}`
          : `observation:${issue.id}:${index}`;
        const previous = people.get(id);
        people.set(id, {
          id,
          accountId: person.accountId,
          displayName: person.displayName
            ? { state: 'available', value: person.displayName }
            : { state: 'unavailable', reason: 'missing' },
          active:
            typeof person.active === 'boolean'
              ? { state: 'available', value: person.active }
              : { state: 'unavailable', reason: 'missing' },
          evidence: [...(previous?.evidence ?? []), source],
        });
      }
    }
    if (context?.links.state !== 'unavailable' && context?.links) {
      for (const link of context.links.items) {
        const id = `${issue.id}:${link.id}:${link.direction}`;
        relationships.set(id, {
          id,
          sourceId: issue.id,
          targetId: link.target.id,
          targetKey: link.target.key,
          label: link.relationship,
          basis: link.basis,
          direction: link.direction,
          sourceTypeId: link.type.id,
          evidence: [source],
        });
      }
    }
  }
  const confluence = sourceHasData(sources.confluence) ? sources.confluence.data : undefined;
  const graph = sourceHasData(sources.teamworkGraph) ? sources.teamworkGraph.data : undefined;
  const prs = sourceHasData(sources.bitbucket) ? sources.bitbucket.data : [];
  const pages = confluence?.pages ?? [];
  for (const object of [
    ...pages,
    ...prs,
    ...(graph?.people ?? []),
    ...(graph?.teams ?? []),
    ...(graph?.dependencies ?? []),
    ...(graph?.relationships ?? []),
  ])
    evidence.push(...object.evidence);
  const successfulTimes = Object.values(sources).flatMap((source) =>
    source.state === 'available' || source.state === 'partial' ? [source.collectedAt] : [],
  );
  const times = [page.coverage.firstCollectedAt, page.coverage.lastCollectedAt, ...successfulTimes]
    .filter((value) => Number.isFinite(Date.parse(value)))
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return {
    releaseId: `${page.release.kind}:${page.release.id}`,
    title: page.release.title,
    status: page.release.status,
    dueDate: page.release.dueDate,
    issues,
    pages,
    decisions: confluence?.decisions ?? [],
    requirements: confluence?.requirements ?? [],
    pullRequests: prs,
    dependencies: graph?.dependencies ?? [],
    people: [...people.values(), ...(graph?.people ?? [])],
    teams: graph?.teams ?? [],
    relationships: [...relationships.values(), ...(graph?.relationships ?? [])],
    evidence: [...new Map(evidence.map((item) => [`${item.source}:${item.id}`, item])).values()],
    sources,
    collectionWindow: {
      firstCollectedAt: times[0] ?? page.coverage.firstCollectedAt,
      lastCollectedAt: times[times.length - 1] ?? page.coverage.lastCollectedAt,
    },
    coverage: { ...page.coverage, uniqueIssuesLoaded: issues.length },
  };
}
