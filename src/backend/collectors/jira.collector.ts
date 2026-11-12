import type {
  ReleaseIssue,
  ReleaseIssuesPage,
  ReleaseOption,
  ReleaseOptionsPage,
  ReleaseSelection,
} from '../../shared/types/release';
import type { JiraIssueData, JiraReader, JiraVersion, SearchPage } from './jira.types';
import { assertProjectAccess, trustedSiteOrigin } from '../permissions/accessControl';
import { AppError } from '../utils/errors';
import { normalizeJiraIssue } from './jira.normalization';
import { scopeDescriptionReferences } from '../../shared/context/descriptionReferences';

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

  /** Project access and release scope as the invoking user: exactly three Jira requests. */
  async snapshotScope(projectId: string, selection: ReleaseSelection) {
    await assertProjectAccess(this.jira, projectId);
    return this.releaseScope(projectId, selection);
  }

  /** Collects at most `maxPages` search pages (50 issues each), one Jira request per page.
   * Call only after snapshotScope, which supplies the server-built release clause. */
  async snapshotIssues(projectId: string, clause: string, maxPages: number) {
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
      for (const issue of page.issues) issues.set(issue.id, normalizeJiraIssue(issue, collectedAt));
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

  /** One ID-only search as the invoking user. Fails closed unless Jira confirms a complete result. */
  async visibleIssueIds(projectId: string, ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    if (ids.length > 100 || !ids.every((id) => /^[1-9]\d{0,19}$/.test(id)))
      throw new AppError('UPSTREAM_ERROR', 'The saved issue list is invalid.');
    const page = await this.jira.searchIds(`project = ${projectId} AND id in (${ids.join(',')})`);
    if (page.isLast !== true || !Array.isArray(page.issues))
      throw new AppError(
        'UPSTREAM_ERROR',
        'Jira could not confirm which saved issues you can still see. Try again.',
      );
    const requested = new Set(ids);
    return new Set(page.issues.map((item) => item.id).filter((id) => requested.has(id)));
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
