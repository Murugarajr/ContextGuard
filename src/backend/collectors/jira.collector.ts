import type {
  ReleaseIssue,
  ReleaseIssuesPage,
  ReleaseOption,
  ReleaseOptionsPage,
  ReleaseSelection,
} from '../../shared/types/release';
import type { JiraIssueData, JiraReader, JiraVersion, SearchPage } from './jira.types';
import type { ConfluenceReferenceCandidate } from '../../shared/types/confluence';
import { MAX_JIRA_PAGES_FOR_CONFLUENCE } from '../../shared/types/confluence';
import { MAX_JIRA_PAGES_FOR_DEPENDENCIES } from '../../shared/types/dependency';
import { assertProjectAccess, trustedSiteOrigin } from '../permissions/accessControl';
import { AppError } from '../utils/errors';
import { normalizeJiraIssue } from './jira.normalization';
import { scopeDescriptionReferences } from '../../shared/context/descriptionReferences';
import type { ClaimIssueFacts } from '../../shared/semantic/claimInput';
import { claimIssueFacts } from './jira.claimFacts';

/**
 * Safety budget for one visibility batch: at most this many ID-only requests. It bounds work and
 * runaway pagination; it is not a guarantee that every valid Jira pagination sequence fits. A
 * batch that needs more fails closed.
 */
export const MAX_VISIBILITY_REQUESTS = 10;

const ISSUE_ID = /^[1-9]\d{0,19}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** A continuation token is a string with at least one non-whitespace character. It is sent back
 * unchanged, never trimmed. null, '', whitespace-only and non-string values are invalid. */
const isValidToken = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;

const visibilityIncomplete = () =>
  new AppError(
    'UPSTREAM_ERROR',
    'Jira could not confirm which saved issues you can still see. Try again.',
  );

const versionOption = (version: JiraVersion): ReleaseOption => ({
  kind: 'version',
  id: version.id,
  title: version.name,
  status: version.archived ? 'Archived' : version.released ? 'Released' : 'Unreleased',
  ...(version.releaseDate ? { dueDate: version.releaseDate } : {}),
});

const epicOption = (issue: JiraIssueData): ReleaseOption => ({
  kind: 'epic',
  id: issue.id,
  title: `${issue.key}: ${issue.fields.summary ?? 'Summary unavailable'}`,
  status: issue.fields.status?.name ?? 'Status unavailable',
});

function nextCursor(page: SearchPage, previous?: string): string | undefined {
  if (page.isLast === true) return undefined;
  if (!page.nextPageToken || page.nextPageToken === previous) {
    throw new AppError(
      'UPSTREAM_ERROR',
      'Jira returned incomplete pagination information. Refresh to try again.',
    );
  }
  return page.nextPageToken;
}

export class JiraReleaseCollector {
  constructor(private readonly jira: JiraReader) {}

  async list(
    projectId: string,
    paging: {
      versionStartAt?: number;
      epicNextPageToken?: string;
      versionsDone?: boolean;
      epicsDone?: boolean;
    } = {},
  ): Promise<ReleaseOptionsPage> {
    await assertProjectAccess(this.jira, projectId);
    const releases: ReleaseOption[] = [];
    let versionStartAt: number | undefined;
    let epicNextPageToken: string | undefined;
    if (!paging.versionsDone) {
      const page = await this.jira.versions(projectId, paging.versionStartAt ?? 0);
      releases.push(...page.values.filter((v) => !v.archived).map(versionOption));
      if (!page.isLast) {
        if (page.values.length === 0)
          throw new AppError(
            'UPSTREAM_ERROR',
            'Jira returned an incomplete version list. Try again.',
          );
        versionStartAt = page.startAt + page.values.length;
      }
    }
    if (!paging.epicsDone) {
      const types = await this.jira.issueTypes(projectId);
      const epicTypes = types.filter((type) => type.hierarchyLevel === 1);
      if (epicTypes.length > 0) {
        // Jira IDs, including issue-type IDs returned by Jira, are validated before JQL interpolation.
        const ids = epicTypes.map((type) => {
          if (!/^[1-9]\d*$/.test(type.id))
            throw new AppError('UPSTREAM_ERROR', 'Jira returned an invalid issue type.');
          return type.id;
        });
        const page = await this.jira.search(
          `project = ${projectId} AND issuetype in (${ids.join(',')}) ORDER BY updated DESC, key ASC`,
          paging.epicNextPageToken,
        );
        releases.push(...page.issues.map(epicOption));
        epicNextPageToken = nextCursor(page, paging.epicNextPageToken);
      }
    }
    return { releases, versionStartAt, epicNextPageToken };
  }

  async issues(
    projectId: string,
    selection: ReleaseSelection,
    pageToken?: string,
  ): Promise<ReleaseIssuesPage> {
    await assertProjectAccess(this.jira, projectId);
    const { release, clause } = await this.releaseScope(projectId, selection);
    const page = await this.jira.search(
      `project = ${projectId} AND ${clause} ORDER BY key ASC`,
      pageToken,
    );
    const nextPageToken = nextCursor(page, pageToken);
    const collectedAt = new Date().toISOString();
    const issues = [
      ...new Map(
        page.issues.map((issue) => [issue.id, normalizeJiraIssue(issue, collectedAt)]),
      ).values(),
    ];
    return {
      release,
      issues,
      nextPageToken,
      collectedAt,
      coverage: {
        scope: 'visible-issues-in-selected-release',
        startedFromFirstPage: pageToken === undefined,
        pagesRetrieved: 1,
        uniqueIssuesLoaded: issues.length,
        hasMore: nextPageToken !== undefined,
        firstCollectedAt: collectedAt,
        lastCollectedAt: collectedAt,
      },
    };
  }

  /** Revalidate one selected issue/reference; never trust a browser-supplied target URL. */
  async reference(projectId: string, selected: ReleaseSelection, issueId: string, pageId: string) {
    await assertProjectAccess(this.jira, projectId);
    const { clause } = await this.releaseScope(projectId, selected);
    const page = await this.jira.search(
      `project = ${projectId} AND ${clause} AND id = ${issueId} ORDER BY key ASC`,
    );
    if (!Array.isArray(page.issues))
      throw new AppError('UPSTREAM_ERROR', 'Jira evidence is invalid.');
    const issue = page.issues.find((item) => item.id === issueId);
    if (!issue || issue.fields.project?.id !== projectId)
      throw new AppError('NOT_FOUND', 'The selected issue is unavailable in this release.');
    // Trusted site identity comes only from Jira instance metadata read after the full preflight.
    // Logs carry closed codes only: never the URL, its parts, an error message or an identifier.
    let info: unknown;
    try {
      info = await this.jira.serverInfo();
    } catch (error) {
      // The client converts every real lookup failure to an AppError; anything else is a bug.
      if (!(error instanceof AppError)) throw error;
      console.error(JSON.stringify({ event: 'site_lookup_failed', code: error.code }));
      return { state: 'site-lookup-failed' as const };
    }
    const site = trustedSiteOrigin(info);
    if (!site.ok) {
      console.error(JSON.stringify({ event: 'site_identity_rejected', reason: site.reason }));
      return { state: 'site-unavailable' as const };
    }
    const origin = site.origin;
    const normalized = normalizeJiraIssue(issue, new Date().toISOString());
    const references = scopeDescriptionReferences(normalized.descriptionReferences, origin);
    const reference =
      references.state === 'available'
        ? references.references.find((item) => item.pageId === pageId)
        : undefined;
    if (!reference)
      throw new AppError(
        'INVALID_INPUT',
        'This supported same-site reference is unavailable in the collected issue description.',
      );
    return { state: 'available' as const, reference, origin };
  }

  /**
   * Collect and deduplicate same-site Confluence page references across a release's Jira issues.
   * With `claimIssueFacts`, also derive the claim-extraction issue fields (summary, status,
   * mention-free acceptance criteria) from the same search results: no extra Jira requests.
   */
  async releaseReferences(
    projectId: string,
    selected: ReleaseSelection,
    options: { claimIssueFacts?: boolean } = {},
  ) {
    await assertProjectAccess(this.jira, projectId);
    const { clause } = await this.releaseScope(projectId, selected);
    const facts = new Map<string, ClaimIssueFacts>();
    const collection = await this.snapshotIssues(
      projectId,
      clause,
      MAX_JIRA_PAGES_FOR_CONFLUENCE,
      options.claimIssueFacts
        ? (raw, normalized) => facts.set(normalized.id, claimIssueFacts(raw, normalized))
        : undefined,
    );
    let info: unknown;
    try {
      info = await this.jira.serverInfo();
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      console.error(JSON.stringify({ event: 'site_lookup_failed', code: error.code }));
      return { state: 'site-lookup-failed' as const };
    }
    const site = trustedSiteOrigin(info);
    if (!site.ok) {
      console.error(JSON.stringify({ event: 'site_identity_rejected', reason: site.reason }));
      return { state: 'site-unavailable' as const };
    }
    const origin = site.origin;
    const candidates = new Map<string, ConfluenceReferenceCandidate>();
    let jiraDescriptionsPartial = false;

    for (const issue of collection.issues) {
      if (issue.descriptionReferences.state === 'unavailable') {
        jiraDescriptionsPartial = true;
        continue;
      }
      if (issue.descriptionReferences.extraction === 'partial') {
        jiraDescriptionsPartial = true;
      }
      const scoped = scopeDescriptionReferences(issue.descriptionReferences, origin);
      if (scoped.state === 'site-unavailable') {
        return { state: 'site-unavailable' as const };
      }
      if (scoped.state !== 'available') {
        jiraDescriptionsPartial = true;
        continue;
      }
      if (scoped.extraction === 'partial') jiraDescriptionsPartial = true;
      const issueRef = {
        issueId: issue.id,
        issueKey: issue.key,
        issueUrl: issue.url,
        collectedAt: issue.collectedAt,
      };
      for (const reference of scoped.references) {
        const existing = candidates.get(reference.pageId);
        if (existing) {
          if (!existing.referencedBy.some((item) => item.issueId === issue.id)) {
            existing.referencedBy.push(issueRef);
          }
          existing.reference = {
            ...existing.reference,
            occurrences: [...existing.reference.occurrences, ...reference.occurrences],
          };
        } else {
          candidates.set(reference.pageId, {
            pageId: reference.pageId,
            url: reference.url,
            reference: {
              ...reference,
              occurrences: [...reference.occurrences],
            },
            referencedBy: [issueRef],
          });
        }
      }
    }

    return {
      state: 'completed' as const,
      origin,
      candidates: [...candidates.values()],
      jiraHasMore: collection.hasMore,
      jiraDescriptionsPartial,
      ...(options.claimIssueFacts ? { claimIssueFacts: facts } : {}),
    };
  }

  /** Project access and release scope as the invoking user: exactly three Jira requests. */
  async snapshotScope(projectId: string, selection: ReleaseSelection) {
    await assertProjectAccess(this.jira, projectId);
    return this.releaseScope(projectId, selection);
  }

  /** Up to `maxPages` pages of release issues at once, in the shape the panel builds page by page. */
  async releaseIssues(
    projectId: string,
    selected: ReleaseSelection,
    maxPages: number,
  ): Promise<ReleaseIssuesPage> {
    const { release, clause } = await this.snapshotScope(projectId, selected);
    const collection = await this.snapshotIssues(projectId, clause, maxPages);
    return {
      release,
      issues: collection.issues,
      collectedAt: collection.lastCollectedAt,
      coverage: {
        scope: 'visible-issues-in-selected-release',
        startedFromFirstPage: true,
        pagesRetrieved: collection.pagesRetrieved,
        uniqueIssuesLoaded: collection.issues.length,
        hasMore: collection.hasMore,
        firstCollectedAt: collection.firstCollectedAt,
        lastCollectedAt: collection.lastCollectedAt,
      },
    };
  }

  /** Collects up to MAX_JIRA_PAGES_FOR_DEPENDENCIES pages of release issues after re-validating access. */
  async releaseIssuesForDependencies(projectId: string, selected: ReleaseSelection) {
    await assertProjectAccess(this.jira, projectId);
    const { clause } = await this.releaseScope(projectId, selected);
    return this.snapshotIssues(projectId, clause, MAX_JIRA_PAGES_FOR_DEPENDENCIES);
  }

  /** Collects at most `maxPages` search pages (50 issues each), one Jira request per page.
   * Call only after snapshotScope, which supplies the server-built release clause. */
  async snapshotIssues(
    projectId: string,
    clause: string,
    maxPages: number,
    inspect?: (raw: JiraIssueData, normalized: ReleaseIssue) => void,
  ) {
    const issues = new Map<string, ReleaseIssue>();
    let token: string | undefined;
    let pagesRetrieved = 0;
    let firstCollectedAt = '';
    let lastCollectedAt = '';
    do {
      const page = await this.jira.search(
        `project = ${projectId} AND ${clause} ORDER BY key ASC`,
        token,
      );
      const collectedAt = new Date().toISOString();
      if (pagesRetrieved === 0) firstCollectedAt = collectedAt;
      lastCollectedAt = collectedAt;
      for (const issue of page.issues) {
        const normalized = normalizeJiraIssue(issue, collectedAt);
        issues.set(issue.id, normalized);
        inspect?.(issue, normalized);
      }
      token = nextCursor(page, token);
      pagesRetrieved++;
    } while (token !== undefined && pagesRetrieved < maxPages);
    return {
      issues: [...issues.values()],
      pagesRetrieved,
      hasMore: token !== undefined,
      firstCollectedAt,
      lastCollectedAt,
    };
  }

  /**
   * ID-only search as the invoking user over one batch of at most 100 saved IDs, following Jira's
   * continuation tokens. Returns only after Jira confirms the result is complete; requested IDs
   * that never come back are treated as not visible (restricted or deleted).
   *
   * Fails closed, returning nothing, on: a page that is not an object or has no `issues` array;
   * an item without a valid issue ID; an ID outside the requested batch; `isLast` that is not a
   * boolean; a final page (`isLast: true`) that still carries a token; a continuing page
   * (`isLast: false`) whose token is invalid or was seen before (including longer cycles); and
   * exceeding the request budget. Request failures keep their own error.
   */
  async visibleIssueIds(projectId: string, ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    if (ids.length > 100 || !ids.every((id) => ISSUE_ID.test(id)))
      throw new AppError('UPSTREAM_ERROR', 'The saved issue list is invalid.');
    const jql = `project = ${projectId} AND id in (${ids.join(',')})`;
    const requested = new Set(ids);
    const visible = new Set<string>();
    const seenTokens = new Set<string>();
    let token: string | undefined;
    for (let request = 1; request <= MAX_VISIBILITY_REQUESTS; request++) {
      const page: unknown = await this.jira.searchIds(jql, token);
      if (!isRecord(page) || !Array.isArray(page.issues)) throw visibilityIncomplete();
      for (const item of page.issues) {
        const id = isRecord(item) ? item.id : undefined;
        if (typeof id !== 'string' || !ISSUE_ID.test(id) || !requested.has(id))
          throw visibilityIncomplete();
        visible.add(id);
      }
      // Absent means the key is missing (or undefined); null, '' and the like are present values.
      const tokenAbsent = page.nextPageToken === undefined;
      if (page.isLast === true) {
        if (!tokenAbsent) throw visibilityIncomplete();
        return visible;
      }
      if (page.isLast !== false) throw visibilityIncomplete();
      const next = page.nextPageToken;
      if (!isValidToken(next) || seenTokens.has(next)) throw visibilityIncomplete();
      seenTokens.add(next);
      token = next;
    }
    // The last allowed page still asked for more: stop without making another request.
    throw visibilityIncomplete();
  }

  private async releaseScope(projectId: string, selection: ReleaseSelection) {
    let release: ReleaseOption;
    let clause: string;
    if (selection.kind === 'version') {
      const version = await this.jira.version(selection.id);
      if (String(version.projectId) !== projectId)
        throw new AppError('PERMISSION_DENIED', 'Choose a release from this project.');
      release = versionOption(version);
      clause = `fixVersion = ${selection.id}`;
    } else {
      const epic = await this.jira.issue(selection.id);
      if (epic.fields.project?.id !== projectId)
        throw new AppError('PERMISSION_DENIED', 'Choose a release from this project.');
      if (epic.fields.issuetype?.hierarchyLevel !== 1)
        throw new AppError('INVALID_INPUT', 'Choose an epic to view its release work.');
      release = epicOption(epic);
      clause = `(parent = ${selection.id} OR id = ${selection.id})`;
    }
    return { release, clause };
  }
}
