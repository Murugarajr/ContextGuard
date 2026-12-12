import type {
  ConfluenceContext,
  GraphContext,
  ContextSources,
  ReleaseContext,
  SourceResult,
  Person,
  ContextRelationship,
} from '../types/context';
import type { ConfluencePage } from '../types/decision';
import type { ReleaseConfluenceResult } from '../types/confluence';
import type { ReleaseDependencyResult } from '../types/dependency';
import type { ReleaseIssuesPage } from '../types/release';
import type { EvidenceLink } from '../types/evidence';

export function sourceHasData<T>(
  source: SourceResult<T>,
): source is Extract<SourceResult<T>, { data: T }> {
  return source.state === 'available' || source.state === 'partial';
}

/** Converts backend bounded Confluence aggregation output into a normalized SourceResult. */
export function toConfluenceSourceResult(
  result: ReleaseConfluenceResult,
): SourceResult<ConfluenceContext> {
  if (result.state === 'not-connected') {
    return { state: 'unavailable', reason: 'not-connected' };
  }
  if (result.state !== 'completed') {
    return { state: 'error', code: result.state, attemptedAt: result.attemptedAt };
  }

  const pages: ConfluencePage[] = [];
  let hasUnavailableOrFailed = false;
  let allDenied = result.pageStates.length > 0;
  let firstErrorCode: string | undefined;

  for (const entry of result.pageStates) {
    if (entry.state === 'collected') {
      allDenied = false;
      const title =
        entry.data.title.state === 'available' ? entry.data.title.value : 'Title unavailable';
      const version = entry.data.version.state === 'available' ? entry.data.version.value : 0;
      const rawContent = entry.data.content;
      const content =
        rawContent.state === 'unavailable'
          ? {
              state: 'unavailable' as const,
              reason:
                rawContent.reason === 'missing' ? ('missing' as const) : ('malformed' as const),
            }
          : { state: 'available' as const, value: rawContent.text };
      const labels =
        entry.labels.state === 'available' || entry.labels.state === 'partial'
          ? { state: 'available' as const, value: entry.labels.items }
          : { state: 'unavailable' as const, reason: 'missing' as const };
      const evidenceLink: EvidenceLink = {
        id: `confluence:${entry.pageId}`,
        source: 'confluence',
        type: 'confluence-page',
        label: title,
        objectKey: entry.pageId,
        url: entry.url,
        collectedAt: entry.collectedAt,
        ...(version > 0 ? { sourceVersion: version } : {}),
      };
      pages.push({
        id: entry.pageId,
        title,
        version,
        content,
        labels,
        ownerId: entry.data.ownerId,
        modifiedAt: entry.data.modifiedAt,
        classification: 'unverified',
        classificationEvidence: [],
        evidence: [evidenceLink],
        ...(entry.data.structuredMetadata
          ? { structuredMetadata: entry.data.structuredMetadata }
          : {}),
        versions: entry.versions,
      });
    } else {
      hasUnavailableOrFailed = true;
      if (entry.state !== 'denied') {
        allDenied = false;
        firstErrorCode ??= entry.reason;
      }
    }
  }

  if (pages.length === 0 && result.totalReferences > 0) {
    if (allDenied) {
      return { state: 'denied', code: 'access-denied', attemptedAt: result.collectedAt };
    }
    return {
      state: 'error',
      code: firstErrorCode ?? 'upstream-error',
      attemptedAt: result.collectedAt,
    };
  }

  const isPartial =
    result.cappedCount > 0 ||
    hasUnavailableOrFailed ||
    result.jiraHasMore ||
    result.jiraDescriptionsPartial;

  return {
    state: isPartial ? 'partial' : 'available',
    data: {
      pages,
      decisions: [],
      requirements: [],
      pageStates: result.pageStates,
      fetchedCount: result.fetchedCount,
      cappedCount: result.cappedCount,
      jiraHasMore: result.jiraHasMore,
      jiraDescriptionsPartial: result.jiraDescriptionsPartial,
    },
    collectedAt: result.collectedAt,
    coverage: {
      hasMore: result.cappedCount > 0 || result.jiraHasMore,
      scope: 'explicitly-referenced-pages',
    },
  };
}

/** Converts bounded Teamwork Graph dependency output into a normalized SourceResult. */
export function toTeamworkGraphSourceResult(
  result: ReleaseDependencyResult,
): SourceResult<GraphContext> {
  if (result.state !== 'completed') {
    return { state: 'error', code: result.state, attemptedAt: result.attemptedAt };
  }

  if (
    result.fatalFailure &&
    result.dependencyStates.every((entry) => entry.state !== 'collected')
  ) {
    if (result.fatalFailure.state === 'denied') {
      return { state: 'denied', code: result.fatalFailure.reason, attemptedAt: result.collectedAt };
    }
    return { state: 'error', code: result.fatalFailure.reason, attemptedAt: result.collectedAt };
  }

  const dependencies: GraphContext['dependencies'] = [];
  const relationships: ContextRelationship[] = [];
  let hasUnavailableOrFailed =
    Boolean(result.fatalFailure) ||
    (result.sourceFailures?.length ?? 0) > 0 ||
    (result.partialErrorCount ?? 0) > 0 ||
    (result.uncheckedIssueCount ?? 0) > 0;
  let allDenied = result.dependencyStates.length > 0;
  let firstErrorCode: string | undefined;

  for (const entry of result.dependencyStates) {
    if (entry.state === 'collected') {
      allDenied = false;
      const depEvidence: EvidenceLink = {
        id: `teamworkGraph:${entry.targetAri}`,
        source: 'teamwork-graph',
        type: 'dependency',
        label: entry.targetKey,
        objectKey: entry.targetKey,
        url: entry.webUrl,
        collectedAt: entry.collectedAt,
      };
      const sourceEvidence: EvidenceLink[] = entry.referencedBy.map((ref) => ({
        id: `jira:${ref.issueId}`,
        source: 'jira',
        type: 'jira-issue',
        label: ref.issueKey,
        objectKey: ref.issueKey,
        url: ref.issueUrl,
        collectedAt: ref.collectedAt,
      }));

      dependencies.push({
        id: entry.targetIssueId,
        title: entry.title,
        relationshipBasis: entry.relationshipBasis,
        readiness:
          entry.readiness === 'ready'
            ? { state: 'available', value: 'ready' }
            : entry.readiness === 'not-ready'
              ? { state: 'available', value: 'not-ready' }
              : { state: 'unavailable', reason: entry.readinessReason },
        ownerIds: { state: 'unavailable', reason: 'missing' },
        evidence: [depEvidence, ...sourceEvidence],
      });

      for (const ref of entry.referencedBy) {
        relationships.push({
          id: `twg:${ref.issueId}:${entry.targetIssueId}`,
          sourceId: ref.issueId,
          targetId: entry.targetIssueId,
          targetKey: entry.targetKey,
          label: 'blocked by',
          basis: 'explicit-source-relationship',
          direction: 'inward',
          evidence: [depEvidence],
        });
      }
    } else {
      hasUnavailableOrFailed = true;
      if (entry.state !== 'denied') {
        allDenied = false;
        firstErrorCode ??= entry.reason;
      }
    }
  }

  if (
    dependencies.length === 0 &&
    result.totalTargetsDiscovered > 0 &&
    allDenied &&
    !result.dependencyStates.some(
      (entry) => entry.state !== 'collected' && entry.reason === 'omitted-or-inaccessible',
    )
  ) {
    return {
      state: 'denied',
      code: firstErrorCode ?? 'access-denied',
      attemptedAt: result.collectedAt,
    };
  }

  const isPartial = result.cappedCount > 0 || hasUnavailableOrFailed || result.jiraHasMore;

  return {
    state: isPartial ? 'partial' : 'available',
    data: {
      people: [],
      teams: [],
      dependencies,
      relationships,
      dependencyStates: result.dependencyStates,
      fetchedRequests: result.fetchedRequests,
      cappedCount: result.cappedCount,
      jiraHasMore: result.jiraHasMore,
      ...(result.sourceFailures?.length ? { sourceFailures: result.sourceFailures } : {}),
      ...(result.partialErrorCount ? { partialErrorCount: result.partialErrorCount } : {}),
      ...(result.uncheckedIssueCount ? { uncheckedIssueCount: result.uncheckedIssueCount } : {}),
    },
    collectedAt: result.collectedAt,
    coverage: {
      hasMore: result.cappedCount > 0 || result.jiraHasMore,
      scope: 'release-issue-blocking-dependencies',
    },
  };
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
