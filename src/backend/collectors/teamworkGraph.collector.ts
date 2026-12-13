import {
  TEAMWORK_GRAPH_DEPENDENCY_CAP,
  TEAMWORK_GRAPH_MAX_REQUESTS,
  TEAMWORK_GRAPH_PAGE_SIZE,
  TEAMWORK_GRAPH_TIME_LIMIT_MS,
  type AggregatedDependencyState,
  type DependencySourceIssueRef,
  type ReleaseDependencyResult,
  type SourceIssueFailure,
  type TeamworkGraphFailureReason,
} from '../../shared/types/dependency';
import type { JiraIssueLink } from '../../shared/types/jiraContext';
import type { ReleaseIssue } from '../../shared/types/release';
import type { TeamworkGraphRead, TeamworkGraphReader } from './teamworkGraph.client';

export const TEAMWORK_GRAPH_RETRY_PAUSE_MS = 300;

/** Failures worth one more try. Access, sign-in and rate-limit failures would only fail again. */
const RETRYABLE: ReadonlySet<TeamworkGraphFailureReason> = new Set([
  'graphql-error',
  'upstream-error',
]);

/**
 * Failures where Teamwork Graph broke rather than refused. Only these allow Jira's own link status
 * as a backup: a sign-in or access refusal is an answer, and is never worked around.
 */
const SERVICE_FAILURES: ReadonlySet<TeamworkGraphFailureReason> = new Set([
  'graphql-error',
  'upstream-error',
  'rate-limited',
  'response-limit',
  'malformed',
]);

const CLOUD_ID = /^[a-zA-Z0-9-]{8,128}$/;
const NUMERIC_ID = /^[1-9]\d{0,19}$/;
const ISSUE_ARI = /^ari:cloud:jira:[a-zA-Z0-9-]{8,128}:issue\/([1-9]\d{0,19})$/;

const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const text = (value: unknown, max = 500): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= max
    ? value.trim()
    : undefined;

function safeWebUrl(raw: unknown, fallbackKey: string): string {
  if (typeof raw === 'string' && raw.startsWith('https://')) {
    try {
      const parsed = new URL(raw);
      if (!parsed.username && !parsed.password && parsed.pathname.startsWith('/browse/')) {
        return raw;
      }
    } catch {
      /* fallback below */
    }
  }
  return `/browse/${encodeURIComponent(fallbackKey)}`;
}

function validIso(value: unknown): string | undefined {
  const s = text(value, 64);
  if (!s || !/^\d{4}-\d{2}-\d{2}T/.test(s) || !Number.isFinite(Date.parse(s))) return undefined;
  return s;
}

type CollectedEntry = Extract<AggregatedDependencyState, { state: 'collected' }>;

type ExternalHint = {
  targetIssueId: string;
  targetKey: string;
  summary?: string;
  status?: JiraIssueLink['targetStatus'];
  referencedBy: DependencySourceIssueRef[];
};

function isInwardBlockedByLink(relationship: string, inward: string): boolean {
  return (
    relationship.trim().toLowerCase() === 'is blocked by' &&
    inward.trim().toLowerCase() === 'is blocked by'
  );
}

function readinessFrom(categoryKey: string | undefined): CollectedEntry['readiness'] {
  if (categoryKey === 'done') return 'ready';
  return categoryKey === 'new' || categoryKey === 'indeterminate' ? 'not-ready' : 'unavailable';
}

/** Builds a dependency from the status Jira already returned with its issue link. */
function entryFromJiraLink(hint: ExternalHint, cloudId: string): CollectedEntry | undefined {
  const readiness = readinessFrom(hint.status?.categoryKey);
  const source = hint.referencedBy[0];
  if (!hint.status || !source || readiness === 'unavailable') return undefined;
  const summary = text(hint.summary, 300) ?? '';
  return {
    state: 'collected',
    targetIssueId: hint.targetIssueId,
    targetAri: `ari:cloud:jira:${cloudId}:issue/${hint.targetIssueId}`,
    targetKey: hint.targetKey,
    summary,
    title: summary ? `${hint.targetKey}: ${summary}` : hint.targetKey,
    webUrl: `/browse/${encodeURIComponent(hint.targetKey)}`,
    relationshipBasis: 'BLOCKED_BY',
    readFrom: 'jira-issue-link',
    ...(hint.status.name ? { statusName: hint.status.name } : {}),
    statusCategoryKey: hint.status.categoryKey,
    readiness,
    readinessReason: 'missing',
    referencedBy: hint.referencedBy,
    // When Jira was read, not when Teamwork Graph failed.
    collectedAt: source.collectedAt,
  };
}

function extractNodeEntry(
  rawNode: unknown,
  cloudId: string,
  sourceRef: DependencySourceIssueRef,
  collectedAt: string,
): CollectedEntry | undefined {
  const node = object(rawNode);
  if (!node) return undefined;
  const rawAri = text(node.id, 300);
  const ariMatch = rawAri ? ISSUE_ARI.exec(rawAri) : null;
  const rawIssueId = text(node.issueId, 32);
  const targetIssueId = rawIssueId && NUMERIC_ID.test(rawIssueId) ? rawIssueId : ariMatch?.[1];
  if (!targetIssueId) return undefined;

  const targetAri = rawAri ?? `ari:cloud:jira:${cloudId}:issue/${targetIssueId}`;
  const targetKey = text(node.key, 64) ?? `Issue ${targetIssueId}`;
  const summary = text(node.summary, 300) ?? '';
  const title = summary ? `${targetKey}: ${summary}` : targetKey;
  const status = object(node.status);
  const statusName = text(status?.name, 100);
  const categoryKey = text(object(status?.statusCategory)?.key, 64)?.toLowerCase();
  const resolvedAt = validIso(node.resolvedAt);

  const readiness = readinessFrom(categoryKey);
  const readinessReason =
    readiness === 'unavailable' && categoryKey !== undefined ? 'malformed' : 'missing';

  return {
    state: 'collected',
    targetIssueId,
    targetAri,
    targetKey,
    summary,
    title,
    webUrl: safeWebUrl(node.webUrl, targetKey),
    relationshipBasis: 'BLOCKED_BY',
    ...(statusName ? { statusName } : {}),
    ...(categoryKey ? { statusCategoryKey: categoryKey } : {}),
    ...(resolvedAt ? { resolvedAt } : {}),
    readiness,
    readinessReason,
    referencedBy: [sourceRef],
    collectedAt,
  };
}

function mergeRef(refs: DependencySourceIssueRef[], next: DependencySourceIssueRef) {
  if (!refs.some((item) => item.issueId === next.issueId)) refs.push(next);
}

/**
 * Collects bounded cross-release Jira dependencies via invoking-user Teamwork Graph calls. If
 * Teamwork Graph breaks, uses the status Jira returned with its issue links, and says so.
 */
export class TeamworkGraphCollector {
  constructor(
    private readonly reader: TeamworkGraphReader,
    private readonly pause: (ms: number) => Promise<void> = (ms) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
  ) {}

  /** Asks once, but never waits past the deadline. A read that is too slow counts as a failure. */
  private async ask(
    input: Parameters<TeamworkGraphReader['queryHierarchy']>[0],
    deadline: number,
  ): Promise<TeamworkGraphRead> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.reader.queryHierarchy(input),
        new Promise<TeamworkGraphRead>((resolve) => {
          timer = setTimeout(
            () =>
              resolve({
                state: 'failed',
                reason: 'upstream-error',
                attemptedAt: new Date().toISOString(),
              }),
            Math.max(0, deadline - Date.now()),
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Teamwork Graph sometimes fails one query and answers the next. Retries that query once, if
   * the request budget allows. Logs the query's position and outcome only: no issue keys or IDs.
   */
  private async read(
    input: Parameters<TeamworkGraphReader['queryHierarchy']>[0],
    query: number,
    canRetry: boolean,
    deadline: number,
  ): Promise<{ read: TeamworkGraphRead; requests: number }> {
    const first = await this.ask(input, deadline);
    if (first.state === 'available' || !RETRYABLE.has(first.reason)) {
      return { read: first, requests: 1 };
    }
    const log = (
      outcome: 'recovered' | 'failed' | 'no-requests-left' | 'no-time-left',
      retryReason?: string,
    ) =>
      console.log(
        JSON.stringify({
          event: 'teamwork_graph_retry',
          query,
          reason: first.reason,
          outcome,
          ...(retryReason ? { retryReason } : {}),
        }),
      );
    if (!canRetry) {
      log('no-requests-left');
      return { read: first, requests: 1 };
    }
    if (Date.now() + TEAMWORK_GRAPH_RETRY_PAUSE_MS >= deadline) {
      log('no-time-left');
      return { read: first, requests: 1 };
    }
    await this.pause(TEAMWORK_GRAPH_RETRY_PAUSE_MS);
    const second = await this.ask(input, deadline);
    if (second.state === 'available') log('recovered');
    else log('failed', second.reason);
    return { read: second, requests: 2 };
  }

  async collectForRelease(
    issues: readonly ReleaseIssue[],
    cloudId: unknown,
    jiraHasMore: boolean,
    bounds: { cap?: number; maxRequests?: number; timeLimitMs?: number } = {},
  ): Promise<ReleaseDependencyResult> {
    const attemptedAt = new Date().toISOString();
    if (typeof cloudId !== 'string' || !CLOUD_ID.test(cloudId)) {
      return { state: 'cloud-id-unavailable', attemptedAt };
    }

    const safeCap = Math.max(0, Math.floor(bounds.cap ?? TEAMWORK_GRAPH_DEPENDENCY_CAP));
    const maxRequests = Math.max(0, Math.floor(bounds.maxRequests ?? TEAMWORK_GRAPH_MAX_REQUESTS));
    const deadline = Date.now() + (bounds.timeLimitMs ?? TEAMWORK_GRAPH_TIME_LIMIT_MS);
    const outOfTime = () => Date.now() >= deadline;
    const uniqueIssues = [...new Map(issues.map((issue) => [issue.id, issue])).values()].filter(
      (issue) => NUMERIC_ID.test(issue.id),
    );
    const inReleaseIds = new Set(uniqueIssues.map((issue) => issue.id));

    const externalHints = new Map<string, ExternalHint>();
    const issueHasExternalHint = new Set<string>();
    for (const issue of uniqueIssues) {
      const links = issue.jiraContext?.links;
      if (!links || links.state === 'unavailable') continue;
      const ref: DependencySourceIssueRef = {
        issueId: issue.id,
        issueKey: issue.key,
        issueUrl: issue.url,
        collectedAt: issue.collectedAt,
      };
      for (const link of links.items) {
        if (
          link.direction !== 'inward' ||
          !isInwardBlockedByLink(link.relationship, link.type.inward)
        ) {
          continue;
        }
        if (inReleaseIds.has(link.target.id) || !NUMERIC_ID.test(link.target.id)) continue;
        issueHasExternalHint.add(issue.id);
        const existing = externalHints.get(link.target.id);
        if (existing) {
          mergeRef(existing.referencedBy, ref);
          existing.status ??= link.targetStatus;
        } else {
          externalHints.set(link.target.id, {
            targetIssueId: link.target.id,
            targetKey: link.target.key,
            ...(link.target.summary ? { summary: link.target.summary } : {}),
            ...(link.targetStatus ? { status: link.targetStatus } : {}),
            referencedBy: [ref],
          });
        }
      }
    }

    // Prioritize issues carrying outside-release blocking links so the request budget inspects them first.
    const prioritizedIssues = [
      ...uniqueIssues.filter((issue) => issueHasExternalHint.has(issue.id)),
      ...uniqueIssues.filter((issue) => !issueHasExternalHint.has(issue.id)),
    ];

    const collected = new Map<string, CollectedEntry>();
    const overflowTargets = new Map<
      string,
      { targetIssueId: string; targetKey?: string; referencedBy: DependencySourceIssueRef[] }
    >();
    const queriedIssues = new Set<string>();
    const sourceHadPartialErrors = new Set<string>();
    let partialErrorCount = 0;
    const failedBySourceIssue = new Map<string, SourceIssueFailure>();
    const truncatedIssues = new Set<string>();
    let fetchedRequests = 0;
    let queryCount = 0;
    let fatalStop:
      | { state: 'unavailable' | 'denied' | 'failed'; reason: TeamworkGraphFailureReason }
      | undefined;
    let anySuccess = false;
    let lastError:
      | { state: 'unavailable' | 'denied' | 'failed'; reason: TeamworkGraphFailureReason }
      | undefined;

    for (const issue of prioritizedIssues) {
      if (fetchedRequests >= maxRequests || fatalStop || collected.size >= safeCap || outOfTime())
        break;
      const issueRef: DependencySourceIssueRef = {
        issueId: issue.id,
        issueKey: issue.key,
        issueUrl: issue.url,
        collectedAt: issue.collectedAt,
      };
      const issueAri = `ari:cloud:jira:${cloudId}:issue/${issue.id}`;
      let cursor: string | undefined;
      const seenCursors = new Set<string>();
      let hasNextPage = false;

      do {
        if (fetchedRequests >= maxRequests || collected.size >= safeCap) break;
        const { read, requests } = await this.read(
          { issueAri, first: TEAMWORK_GRAPH_PAGE_SIZE, after: cursor },
          ++queryCount,
          fetchedRequests + 2 <= maxRequests,
          deadline,
        );
        fetchedRequests += requests;

        if (read.state !== 'available') {
          hasNextPage = false;
          lastError = { state: read.state, reason: read.reason };
          failedBySourceIssue.set(issue.id, {
            issueId: issue.id,
            issueKey: issue.key,
            issueUrl: issue.url,
            state: read.state,
            reason: read.reason,
            attemptedAt: read.attemptedAt,
          });
          if (
            read.reason === 'authentication-required' ||
            read.reason === 'access-denied' ||
            read.reason === 'rate-limited' ||
            read.reason === 'request-not-allowed'
          ) {
            fatalStop = { state: read.state, reason: read.reason };
          }
          break;
        }

        const hierarchy = object(object(read.data)?.jiraWorkItemHierarchy);
        const edges = hierarchy?.edges;
        if (!hierarchy || !Array.isArray(edges)) {
          lastError = { state: 'failed', reason: 'malformed' };
          failedBySourceIssue.set(issue.id, {
            issueId: issue.id,
            issueKey: issue.key,
            issueUrl: issue.url,
            state: 'failed',
            reason: 'malformed',
            attemptedAt: read.collectedAt,
          });
          break;
        }

        anySuccess = true;
        queriedIssues.add(issue.id);
        if ((read.partialErrors ?? 0) > 0) {
          partialErrorCount += read.partialErrors ?? 0;
          sourceHadPartialErrors.add(issue.id);
        }

        for (const rawEdge of edges) {
          const entry = extractNodeEntry(
            object(rawEdge)?.node,
            cloudId,
            issueRef,
            read.collectedAt,
          );
          if (!entry || inReleaseIds.has(entry.targetIssueId)) continue;

          const existing = collected.get(entry.targetIssueId);
          if (existing) {
            mergeRef(existing.referencedBy, issueRef);
          } else if (collected.size < safeCap) {
            collected.set(entry.targetIssueId, entry);
          } else {
            const over = overflowTargets.get(entry.targetIssueId);
            if (over) mergeRef(over.referencedBy, issueRef);
            else {
              overflowTargets.set(entry.targetIssueId, {
                targetIssueId: entry.targetIssueId,
                targetKey: entry.targetKey,
                referencedBy: [issueRef],
              });
            }
          }
        }

        const pageInfo = object(hierarchy.pageInfo);
        const nextCursor =
          pageInfo?.hasNextPage === true ? text(pageInfo.endCursor, 4096) : undefined;
        hasNextPage = Boolean(nextCursor && !seenCursors.has(nextCursor));
        if (nextCursor) {
          seenCursors.add(nextCursor);
          cursor = nextCursor;
        } else {
          cursor = undefined;
        }
      } while (
        hasNextPage &&
        fetchedRequests < maxRequests &&
        collected.size < safeCap &&
        !outOfTime()
      );
      if (hasNextPage) truncatedIssues.add(issue.id);
    }

    const dependencyStates: AggregatedDependencyState[] = [...collected.values()];
    const cappedEntries: Extract<AggregatedDependencyState, { state: 'not-collected' }>[] = [];
    const notRequestedEntries: Extract<AggregatedDependencyState, { state: 'not-collected' }>[] =
      [];
    const failedOrOmittedEntries: Extract<
      AggregatedDependencyState,
      { state: 'unavailable' | 'denied' | 'failed' }
    >[] = [];

    for (const overflow of overflowTargets.values()) {
      const hint = externalHints.get(overflow.targetIssueId);
      const refs = [...overflow.referencedBy];
      if (hint) {
        for (const ref of hint.referencedBy) mergeRef(refs, ref);
      }
      cappedEntries.push({
        state: 'not-collected',
        targetIssueId: overflow.targetIssueId,
        targetKey: overflow.targetKey ?? hint?.targetKey,
        referencedBy: refs,
        reason: 'limit-reached',
      });
    }

    let remainingCap = Math.max(0, safeCap - collected.size - overflowTargets.size);
    const failureReasons = [...failedBySourceIssue.values()].map((entry) => entry.reason);
    const useJiraStatus =
      (failureReasons.length > 0 || partialErrorCount > 0 || outOfTime()) &&
      failureReasons.every((reason) => SERVICE_FAILURES.has(reason));
    let readFromJira = 0;

    for (const hint of externalHints.values()) {
      if (collected.has(hint.targetIssueId) || overflowTargets.has(hint.targetIssueId)) continue;

      const allSourcesQueriedCleanly = hint.referencedBy.every(
        (ref) => queriedIssues.has(ref.issueId) && !sourceHadPartialErrors.has(ref.issueId),
      );
      const hasPartialErrorSource = hint.referencedBy.some((ref) =>
        sourceHadPartialErrors.has(ref.issueId),
      );
      const failedSource = hint.referencedBy
        .map((ref) => failedBySourceIssue.get(ref.issueId))
        .find((entry) => entry !== undefined);

      if (allSourcesQueriedCleanly) {
        failedOrOmittedEntries.push({
          state: 'unavailable',
          targetIssueId: hint.targetIssueId,
          targetKey: hint.targetKey,
          referencedBy: hint.referencedBy,
          reason: 'omitted-or-inaccessible',
          attemptedAt,
        });
        continue;
      }

      const jiraEntry =
        useJiraStatus && remainingCap > 0 ? entryFromJiraLink(hint, cloudId) : undefined;
      if (jiraEntry) {
        remainingCap--;
        readFromJira++;
        dependencyStates.push(jiraEntry);
      } else if (hasPartialErrorSource) {
        if (remainingCap > 0) {
          remainingCap--;
          failedOrOmittedEntries.push({
            state: 'failed',
            targetIssueId: hint.targetIssueId,
            targetKey: hint.targetKey,
            referencedBy: hint.referencedBy,
            reason: 'graphql-error',
            attemptedAt,
          });
        } else {
          cappedEntries.push({
            state: 'not-collected',
            targetIssueId: hint.targetIssueId,
            targetKey: hint.targetKey,
            referencedBy: hint.referencedBy,
            reason: 'limit-reached',
          });
        }
      } else if (failedSource) {
        if (remainingCap > 0) {
          remainingCap--;
          const mappedReason =
            failedSource.reason === 'access-denied'
              ? 'access-denied'
              : failedSource.reason === 'authentication-required'
                ? 'authentication-required'
                : failedSource.reason === 'rate-limited'
                  ? 'rate-limited'
                  : 'source-query-failed';
          notRequestedEntries.push({
            state: 'not-collected',
            targetIssueId: hint.targetIssueId,
            targetKey: hint.targetKey,
            referencedBy: hint.referencedBy,
            reason: mappedReason,
            ...(mappedReason === 'source-query-failed'
              ? { sourceFailureReason: failedSource.reason }
              : {}),
          });
        } else {
          cappedEntries.push({
            state: 'not-collected',
            targetIssueId: hint.targetIssueId,
            targetKey: hint.targetKey,
            referencedBy: hint.referencedBy,
            reason: 'limit-reached',
          });
        }
      } else if (
        fatalStop &&
        (fatalStop.reason === 'authentication-required' ||
          fatalStop.reason === 'access-denied' ||
          fatalStop.reason === 'rate-limited')
      ) {
        notRequestedEntries.push({
          state: 'not-collected',
          targetIssueId: hint.targetIssueId,
          targetKey: hint.targetKey,
          referencedBy: hint.referencedBy,
          reason: fatalStop.reason,
        });
      } else {
        cappedEntries.push({
          state: 'not-collected',
          targetIssueId: hint.targetIssueId,
          targetKey: hint.targetKey,
          referencedBy: hint.referencedBy,
          reason: 'limit-reached',
        });
      }
    }

    dependencyStates.push(...failedOrOmittedEntries, ...cappedEntries, ...notRequestedEntries);

    if (readFromJira > 0)
      console.log(JSON.stringify({ event: 'dependency_status_from_jira', count: readFromJira }));

    const sourceFailures = [...failedBySourceIssue.values()];
    // Issues a limit left unread. Without this count, they would look like issues with no blockers.
    const uncheckedIssueCount = uniqueIssues.filter(
      (issue) =>
        truncatedIssues.has(issue.id) ||
        (!queriedIssues.has(issue.id) && !failedBySourceIssue.has(issue.id)),
    ).length;
    const fatalFailure =
      !anySuccess && (fatalStop ?? lastError) ? (fatalStop ?? lastError) : undefined;

    return {
      state: 'completed',
      collectedAt: new Date().toISOString(),
      totalTargetsDiscovered: dependencyStates.length,
      fetchedRequests,
      cappedCount: cappedEntries.length,
      dependencyStates,
      jiraHasMore,
      ...(sourceFailures.length > 0 ? { sourceFailures } : {}),
      ...(partialErrorCount > 0 ? { partialErrorCount } : {}),
      ...(uncheckedIssueCount > 0 ? { uncheckedIssueCount } : {}),
      ...(fatalFailure ? { fatalFailure } : {}),
    };
  }
}
