import type {
  ReleaseIssuesPage,
  ReleaseOption,
  ReleaseOptionsPage,
  ReleaseSelection,
} from '../../shared/types/release';
import type { JiraIssueData, JiraReader, JiraVersion, SearchPage } from './jira.types';
import { assertProjectAccess } from '../permissions/accessControl';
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
    const project = await assertProjectAccess(this.jira, projectId);
    const { clause } = await this.releaseScope(projectId, selected);
    const page = await this.jira.search(
      `project = ${projectId} AND ${clause} AND id = ${issueId} ORDER BY key ASC`,
    );
    if (!Array.isArray(page.issues))
      throw new AppError('UPSTREAM_ERROR', 'Jira evidence is invalid.');
    const issue = page.issues.find((item) => item.id === issueId);
    if (!issue || issue.fields.project?.id !== projectId)
      throw new AppError('NOT_FOUND', 'The selected issue is unavailable in this release.');
    let origin: string | undefined;
    try {
      const self = new URL(project.self ?? '');
      if (
        self.protocol === 'https:' &&
        !self.username &&
        !self.password &&
        !self.search &&
        !self.hash &&
        [
          `/rest/api/2/project/${projectId}`,
          `/rest/api/3/project/${projectId}`,
          `/rest/api/2/project/${project.key}`,
          `/rest/api/3/project/${project.key}`,
        ].includes(self.pathname)
      )
        origin = self.origin;
    } catch {
      /* Missing trusted site metadata must not become a guessed host. */
    }
    if (!origin) return { state: 'site-unavailable' as const };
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
