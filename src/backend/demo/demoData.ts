import {
  DEMO_PAGE_TITLE,
  DEMO_RELEASE_DESCRIPTION,
  DEMO_RELEASE_NAME,
  demoIssues,
  demoPageBody,
  type DemoIssueId,
} from '../../shared/demo/demoContent';
import type {
  DemoBlockedReason,
  DemoCheck,
  DemoFailureReason,
  DemoItem,
  DemoResult,
  DemoStep,
} from '../../shared/types/demo';
import type { ConnectionState } from '../collectors/confluence.client';
import type { JiraReader } from '../collectors/jira.types';
import { assertProjectAccess, trustedSiteOrigin } from '../permissions/accessControl';
import { MAX_VERSION_PAGES } from '../rovo/resolveRelease';
import type { DemoClient } from './demo.client';

const NEEDED_FIELDS = ['summary', 'description', 'labels', 'fixVersions'] as const;
const FILLED_FIELDS: ReadonlySet<string> = new Set([...NEEDED_FIELDS, 'project', 'issuetype']);
const FIELD_NAMES: Record<string, string> = {
  summary: 'Summary',
  description: 'Description',
  labels: 'Labels',
  fixVersions: 'Fix versions',
};
const MAX_ISSUE_TYPES = 5;

type IssueType = { id: string; name: string; canAssign: boolean };
type Prepared = {
  project: { id: string; key: string; name: string };
  issueType: IssueType;
  linkTypeId: string;
  origin: string;
};

const blocked = (reason: DemoBlockedReason, fields?: string[]) =>
  ({ state: 'blocked', reason, ...(fields ? { fields } : {}) }) as const;

export class DemoDataService {
  constructor(
    private readonly jira: JiraReader,
    private readonly client: DemoClient,
    private readonly connection: (cloudId: unknown) => ConnectionState,
  ) {}

  /** Everything that could stop creation is checked here, before the first write. */
  private async prepare(
    projectId: string,
  ): Promise<{ ready: Prepared } | { stop: Exclude<DemoCheck, { state: 'ready' }> }> {
    const project = await assertProjectAccess(this.jira, projectId);
    const existing = await this.existingRelease(projectId);
    if (existing) return { stop: { state: 'exists', releaseId: existing } };

    const permissions = await this.client.permissions(projectId);
    if (!permissions.has('ADMINISTER') && !permissions.has('ADMINISTER_PROJECTS'))
      return { stop: blocked('no-release-permission') };
    if (!permissions.has('CREATE_ISSUES')) return { stop: blocked('no-issue-permission') };
    if (!permissions.has('LINK_ISSUES')) return { stop: blocked('no-link-permission') };

    const linkType = (await this.client.linkTypes()).find(
      (type) => type.id && type.inward.trim().toLowerCase() === 'is blocked by',
    );
    if (!linkType) return { stop: blocked('no-blocks-link') };

    const issueType = await this.suitableIssueType(projectId);
    if ('releasesOff' in issueType) return { stop: blocked('releases-off') };
    if ('problems' in issueType)
      return { stop: blocked('unsuitable-issue-types', issueType.problems) };

    const site = trustedSiteOrigin(await this.jira.serverInfo());
    if (!site.ok) return { stop: blocked('site-unavailable') };
    return {
      ready: {
        project: { id: project.id, key: project.key, name: project.name ?? project.key },
        issueType,
        linkTypeId: linkType.id,
        origin: site.origin,
      },
    };
  }

  private async existingRelease(projectId: string): Promise<string | undefined> {
    let startAt = 0;
    for (let request = 0; request < MAX_VERSION_PAGES; request++) {
      const page = await this.jira.versions(projectId, startAt);
      const found = page.values.find((version) => version.name.trim() === DEMO_RELEASE_NAME);
      if (found) return found.id;
      if (page.isLast || page.values.length === 0) return undefined;
      startAt = page.startAt + page.values.length;
    }
    // Not found in a very long list. Jira itself rejects a second release with the same name.
    return undefined;
  }

  /** The first standard issue type that accepts our fields and requires nothing else. */
  private async suitableIssueType(
    projectId: string,
  ): Promise<IssueType | { releasesOff: true } | { problems: string[] }> {
    const types = (await this.client.issueTypes(projectId))
      .filter((type) => type.id && type.hierarchyLevel === 0)
      .sort((a, b) => Number(b.name === 'Task') - Number(a.name === 'Task'));
    let problems: string[] | undefined;
    let releasesOff = false;
    for (const type of types.slice(0, MAX_ISSUE_TYPES)) {
      const fields = await this.client.fields(projectId, type.id);
      const available = new Set(fields.map((field) => field.id));
      const found = [
        ...NEEDED_FIELDS.filter((field) => !available.has(field)).map(
          (field) => `${FIELD_NAMES[field]} is not available`,
        ),
        ...fields
          .filter((field) => field.required && !field.hasDefault && !FILLED_FIELDS.has(field.id))
          .map((field) => `${field.name || field.id} is required`),
      ];
      if (found.length === 0)
        return { id: type.id, name: type.name, canAssign: available.has('assignee') };
      // New team-managed projects have no Fix versions field until Releases is added.
      if (found.length === 1 && !available.has('fixVersions')) releasesOff = true;
      problems ??= found;
    }
    if (releasesOff) return { releasesOff };
    return { problems: problems ?? ['No standard issue type is available'] };
  }

  async check(projectId: string, cloudId: unknown): Promise<DemoCheck> {
    const prepared = await this.prepare(projectId);
    if ('stop' in prepared) return prepared.stop;
    const { project, issueType } = prepared.ready;
    const connected = this.connection(cloudId) !== 'not-connected';
    const found = connected ? await this.client.spaces() : undefined;
    return {
      state: 'ready',
      project: { key: project.key, name: project.name },
      issueType: issueType.name,
      spaces: found?.spaces ?? [],
      moreSpaces: found?.more ?? false,
      confluence: !connected ? 'not-connected' : found ? 'available' : 'unavailable',
    };
  }

  /**
   * Creates the demo once, as the user, and stops at the first failure. The page comes first
   * because it is the step most likely to be refused, and stopping there leaves nothing behind.
   */
  async create(
    projectId: string,
    spaceId: string | undefined,
    accountId?: string,
  ): Promise<DemoResult> {
    const prepared = await this.prepare(projectId);
    if ('stop' in prepared) return prepared.stop;
    const { project, issueType, linkTypeId, origin } = prepared.ready;
    const items: DemoItem[] = [];
    const stopped = (step: DemoStep, reason: DemoFailureReason): DemoResult => ({
      state: 'stopped',
      step,
      reason,
      items,
    });

    let pageUrl: string | undefined;
    if (spaceId) {
      const page = await this.client.createPage({
        spaceId,
        title: DEMO_PAGE_TITLE,
        body: demoPageBody(),
      });
      if (!page.ok) return stopped('page', page.reason);
      const path = `/wiki/pages/viewpage.action?pageId=${page.id}`;
      pageUrl = `${origin}${path}`;
      items.push({ kind: 'page', label: DEMO_PAGE_TITLE, url: path });
    }

    const release = await this.client.createRelease({
      projectId: project.id,
      name: DEMO_RELEASE_NAME,
      description: DEMO_RELEASE_DESCRIPTION,
    });
    if (!release.ok) return stopped('release', release.reason);
    items.push({
      kind: 'release',
      label: DEMO_RELEASE_NAME,
      url: `/projects/${encodeURIComponent(project.key)}/versions/${release.id}`,
    });

    // Without an assignee, Jira may give the demo work to the project lead or another colleague.
    let assignToUser = issueType.canAssign && accountId !== undefined;
    const created = new Map<DemoIssueId, string>();
    for (const issue of demoIssues(pageUrl)) {
      const fields = {
        project: { id: project.id },
        issuetype: { id: issueType.id },
        summary: issue.summary,
        description: issue.description,
        labels: issue.labels,
        ...(issue.inRelease ? { fixVersions: [{ id: release.id }] } : {}),
      };
      let result = await this.client.createIssue(
        assignToUser ? { ...fields, assignee: { accountId } } : fields,
      );
      // Jira refuses users it can't assign. A refusal created nothing, so one more try is safe.
      if (assignToUser && created.size === 0 && !result.ok && result.reason === 'rejected') {
        assignToUser = false;
        result = await this.client.createIssue(fields);
      }
      if (!result.ok) return stopped('issue', result.reason);
      created.set(issue.id, result.id);
      const key = result.key ?? result.id;
      items.push({
        kind: 'issue',
        label: `${key}: ${issue.summary}`,
        url: `/browse/${encodeURIComponent(key)}`,
      });
    }

    const link = await this.client.createLink({
      typeId: linkTypeId,
      blockingIssueId: created.get('dependency')!,
      blockedIssueId: created.get('waiting')!,
    });
    if (!link.ok) return stopped('link', link.reason);
    return { state: 'created', releaseId: release.id, items, withPage: pageUrl !== undefined };
  }
}
