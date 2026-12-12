import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DemoClient, DemoWrite } from '../../src/backend/demo/demo.client';
import { DemoDataService } from '../../src/backend/demo/demoData';
import { createDemoHandlers } from '../../src/backend/resolvers/demo.resolver';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { TeamworkGraphCollector } from '../../src/backend/collectors/teamworkGraph.collector';
import { collectReleaseConfluence } from '../../src/backend/resolvers/context.resolver';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
  toTeamworkGraphSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  DEMO_LABEL,
  DEMO_PAGE_TITLE,
  DEMO_RELEASE_NAME,
  DEMO_SCORE,
  DEMO_SCORE_WITHOUT_PAGE,
} from '../../src/shared/demo/demoContent';
import { DEPENDENCY_READINESS_RULE_ID } from '../../src/shared/risk/dependencyReadiness';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import { makeConfluence, reply } from '../fixtures/confluence';
import { siteUrl } from '../fixtures/descriptions';
import { makeJira } from '../fixtures/jira';

const { requestJira, requestConfluence, asApp } = vi.hoisted(() => ({
  requestJira: vi.fn(),
  requestConfluence: vi.fn(),
  asApp: vi.fn(),
}));
vi.mock('@forge/api', () => ({
  default: { asUser: () => ({ requestJira, requestConfluence }), asApp },
  getAppContext: vi.fn(),
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce(
      (text, part, index) =>
        text + part + (index < values.length ? encodeURIComponent(String(values[index])) : ''),
      '',
    ),
}));
const { demoClient } = await import('../../src/backend/demo/demo.client');

const cloudId = 'cloud-12345678';
const field = (id: string, extra = {}) => ({
  id,
  name: id,
  required: false,
  hasDefault: false,
  ...extra,
});
const usable = ['summary', 'description', 'labels', 'fixVersions'].map((id) => field(id));

function setup() {
  const jira = makeJira();
  vi.mocked(jira.project).mockResolvedValue({ id: '100', key: 'PAY', name: 'Atlas Payments' });
  let next = 1000;
  const created = async (): Promise<DemoWrite> => ({ ok: true, id: String(++next) });
  const client = {
    permissions: vi.fn<DemoClient['permissions']>(
      async () => new Set(['ADMINISTER_PROJECTS', 'CREATE_ISSUES', 'LINK_ISSUES'] as const),
    ),
    issueTypes: vi.fn<DemoClient['issueTypes']>(async () => [
      { id: '1', name: 'Epic', hierarchyLevel: 1 },
      { id: '2', name: 'Bug', hierarchyLevel: 0 },
      { id: '3', name: 'Task', hierarchyLevel: 0 },
    ]),
    fields: vi.fn<DemoClient['fields']>(async () => usable),
    linkTypes: vi.fn<DemoClient['linkTypes']>(async () => [
      { id: '9', name: 'Relates', inward: 'relates to' },
      { id: '10', name: 'Blocks', inward: 'is blocked by' },
    ]),
    spaces: vi.fn<DemoClient['spaces']>(async () => ({
      spaces: [{ id: '77', name: 'Payments' }],
      more: false,
    })),
    createPage: vi.fn<DemoClient['createPage']>(created),
    createRelease: vi.fn<DemoClient['createRelease']>(created),
    createIssue: vi.fn<DemoClient['createIssue']>(async () => {
      const id = String(++next);
      return { ok: true, id, key: `PAY-${id}` };
    }),
    createLink: vi.fn<DemoClient['createLink']>(async () => ({ ok: true, id: '' })),
  };
  const connection = vi.fn(() => 'connected' as 'connected' | 'not-connected' | 'unknown');
  const service = new DemoDataService(jira, client, connection);
  const writes = () =>
    [client.createPage, client.createRelease, client.createIssue, client.createLink].reduce(
      (total, fn) => total + fn.mock.calls.length,
      0,
    );
  return { jira, client, connection, service, writes };
}

describe('checking a project for demo data', () => {
  it('reports where the demo would go and writes nothing', async () => {
    const { service, writes } = setup();
    expect(await service.check('100', cloudId)).toEqual({
      state: 'ready',
      project: { key: 'PAY', name: 'Atlas Payments' },
      issueType: 'Task',
      spaces: [{ id: '77', name: 'Payments' }],
      moreSpaces: false,
      confluence: 'available',
    });
    expect(writes()).toBe(0);
  });

  it('accepts a Jira admin who is not a project admin', async () => {
    const { service, client } = setup();
    client.permissions.mockResolvedValue(new Set(['ADMINISTER', 'CREATE_ISSUES', 'LINK_ISSUES']));
    expect(await service.check('100', cloudId)).toMatchObject({ state: 'ready' });
  });

  it.each([
    ['no-release-permission', ['CREATE_ISSUES', 'LINK_ISSUES']],
    ['no-issue-permission', ['ADMINISTER', 'LINK_ISSUES']],
    ['no-link-permission', ['ADMINISTER', 'CREATE_ISSUES']],
  ] as const)('stops both steps on %s', async (reason, granted) => {
    const { service, client, writes } = setup();
    client.permissions.mockResolvedValue(new Set(granted));
    expect(await service.check('100', cloudId)).toEqual({ state: 'blocked', reason });
    expect(await service.create('100', '77')).toEqual({ state: 'blocked', reason });
    expect(writes()).toBe(0);
  });

  it('stops when the user cannot open the project', async () => {
    const { service, jira, client } = setup();
    vi.mocked(jira.permissions).mockResolvedValue({ permissions: {} });
    await expect(service.create('100', '77')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(client.permissions).not.toHaveBeenCalled();
  });

  it('finds an existing demo release, archived or on a later page, and creates nothing', async () => {
    const { service, jira, writes } = setup();
    const version = (id: string, name: string) => ({ id, name, projectId: 100, archived: true });
    vi.mocked(jira.versions)
      .mockResolvedValueOnce({ values: [version('1', 'v1')], isLast: false, startAt: 0 })
      .mockResolvedValueOnce({
        values: [version('2', DEMO_RELEASE_NAME)],
        isLast: true,
        startAt: 1,
      });
    expect(await service.create('100', '77')).toEqual({ state: 'exists', releaseId: '2' });
    expect(writes()).toBe(0);
  });

  it('uses another issue type when Task needs an extra field, and names it when none fits', async () => {
    const { service, client } = setup();
    const strict = [...usable, field('customfield_1', { name: 'Team', required: true })];
    client.fields.mockImplementation(async (_, type) => (type === '3' ? strict : usable));
    expect(await service.check('100', cloudId)).toMatchObject({ issueType: 'Bug' });
    client.fields.mockResolvedValue(strict.filter((item) => item.id !== 'fixVersions'));
    expect(await service.check('100', cloudId)).toEqual({
      state: 'blocked',
      reason: 'unsuitable-issue-types',
      fields: ['Fix versions is not available', 'Team is required'],
    });
  });

  it('says releases are off when only the Fix versions field is missing', async () => {
    const { service, client, writes } = setup();
    client.fields.mockResolvedValue(usable.filter((item) => item.id !== 'fixVersions'));
    expect(await service.create('100', '77')).toEqual({ state: 'blocked', reason: 'releases-off' });
    expect(writes()).toBe(0);
  });

  it('ignores required fields that Jira fills in itself', async () => {
    const { service, client } = setup();
    client.fields.mockResolvedValue([
      ...usable,
      field('reporter', { required: true, hasDefault: true }),
      field('project', { required: true }),
      field('issuetype', { required: true }),
    ]);
    expect(await service.check('100', cloudId)).toMatchObject({ state: 'ready' });
  });

  it('continues without Confluence when it is not installed or cannot be read', async () => {
    const { service, client, connection } = setup();
    client.spaces.mockResolvedValue(undefined);
    expect(await service.check('100', cloudId)).toMatchObject({ confluence: 'unavailable' });
    client.spaces.mockClear();
    connection.mockReturnValue('not-connected');
    expect(await service.check('100', cloudId)).toMatchObject({
      state: 'ready',
      confluence: 'not-connected',
      spaces: [],
    });
    expect(client.spaces).not.toHaveBeenCalled();
  });
});

describe('creating demo data', () => {
  it('creates one page, one release, five labelled issues and one link', async () => {
    const { service, client } = setup();
    const result = await service.create('100', '77');
    expect(result).toMatchObject({ state: 'created', withPage: true });
    expect('items' in result && result.items.map((item) => item.kind)).toEqual([
      'page',
      'release',
      ...Array(5).fill('issue'),
    ]);
    expect(client.createPage.mock.calls[0]![0]).toMatchObject({
      spaceId: '77',
      title: DEMO_PAGE_TITLE,
    });
    expect(client.createRelease.mock.calls[0]![0]).toMatchObject({
      projectId: '100',
      name: DEMO_RELEASE_NAME,
    });
    const issues = client.createIssue.mock.calls.map(([fields]) => fields);
    for (const fields of issues) {
      expect(fields).toMatchObject({ project: { id: '100' }, issuetype: { id: '3' } });
      expect(fields.labels).toContain(DEMO_LABEL);
      expect(fields.summary).toMatch(/^\[Demo\] /);
    }
    expect(issues.map((fields) => 'fixVersions' in fields)).toEqual([
      true,
      true,
      true,
      true,
      false,
    ]);
    expect(client.createLink).toHaveBeenCalledTimes(1);
  });

  describe('assignee', () => {
    const assignable = [...usable, field('assignee')];
    const assignees = (client: ReturnType<typeof setup>['client']) =>
      client.createIssue.mock.calls.map(([fields]) => fields.assignee);

    it('gives the issues to the user instead of a default assignee', async () => {
      const { service, client } = setup();
      client.fields.mockResolvedValue(assignable);
      expect(await service.create('100', '77', 'user-1')).toMatchObject({ state: 'created' });
      expect(assignees(client)).toEqual(Array(5).fill({ accountId: 'user-1' }));
    });

    it('leaves the choice to Jira when the field is missing or the user is unknown', async () => {
      const { service, client } = setup();
      await service.create('100', '77', 'user-1');
      client.fields.mockResolvedValue(assignable);
      await service.create('100', '77');
      expect(assignees(client)).toEqual(Array(10).fill(undefined));
    });

    it('tries once more without an assignee, only after a clear refusal', async () => {
      const { service, client } = setup();
      client.fields.mockResolvedValue(assignable);
      client.createIssue.mockResolvedValueOnce({ ok: false, reason: 'rejected' });
      expect(await service.create('100', '77', 'user-1')).toMatchObject({ state: 'created' });
      expect(assignees(client)).toEqual([{ accountId: 'user-1' }, ...Array(5).fill(undefined)]);
    });

    it.each([
      ['uncertain', 1],
      ['denied', 1],
      ['rate-limited', 1],
      ['rejected', 2],
    ] as const)('stops after %s with %i attempts', async (reason, attempts) => {
      const { service, client } = setup();
      client.fields.mockResolvedValue(assignable);
      client.createIssue.mockResolvedValue({ ok: false, reason });
      expect(await service.create('100', '77', 'user-1')).toMatchObject({
        state: 'stopped',
        reason,
      });
      expect(client.createIssue).toHaveBeenCalledTimes(attempts);
    });
  });

  it.each([
    ['page', 'createPage', 0],
    ['release', 'createRelease', 1],
    ['issue', 'createIssue', 2],
    ['link', 'createLink', 7],
  ] as const)(
    'stops at the %s step, does not repeat it, and lists what exists',
    async (step, method, count) => {
      const { service, client, writes } = setup();
      client[method].mockResolvedValueOnce({ ok: false, reason: 'uncertain' });
      const result = await service.create('100', '77');
      expect(result).toMatchObject({ state: 'stopped', step, reason: 'uncertain' });
      expect('items' in result && result.items).toHaveLength(count);
      expect(writes()).toBe(count + 1);
    },
  );
});

/** Serves the created items back as Jira, Confluence and Teamwork Graph would. */
async function score(spaceId: string | undefined, graphIsReady = true) {
  const { service, client, jira } = setup();
  const result = await service.create('100', spaceId);
  if (result.state !== 'created') throw new Error(result.state);
  const ids = client.createIssue.mock.results.map(
    (item) => item.value as Promise<{ id: string; key: string }>,
  );
  const issues = await Promise.all(
    client.createIssue.mock.calls.map(async ([fields], index) => ({
      ...(await ids[index]!),
      fields: {
        ...fields,
        status: { name: 'To Do', statusCategory: { key: 'new' } },
        issuetype: { id: '3', name: 'Task', hierarchyLevel: 0 },
        assignee: null,
        resolution: null,
        updated: new Date().toISOString(),
        issuelinks: [] as unknown[],
      } as Record<string, unknown>,
    })),
  );
  const { blockedIssueId, blockingIssueId, typeId } = client.createLink.mock.calls[0]![0];
  const blocking = issues.find((item) => item.id === blockingIssueId)!;
  issues.find((item) => item.id === blockedIssueId)!.fields.issuelinks = [
    {
      id: '500',
      type: { id: typeId, name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
      inwardIssue: { id: blocking.id, key: blocking.key },
    },
  ];
  const version = { id: result.releaseId, name: DEMO_RELEASE_NAME, projectId: 100 };
  vi.mocked(jira.version).mockResolvedValue(version);
  vi.mocked(jira.search).mockResolvedValue({
    isLast: true,
    issues: issues.filter((item) => item.fields.fixVersions) as never,
  });

  const transport = makeConfluence();
  const now = new Date().toISOString();
  vi.mocked(transport.read).mockImplementation(async (kind, id) =>
    reply(
      kind === 'page'
        ? {
            id,
            title: client.createPage.mock.calls[0]![0].title,
            ownerId: null,
            version: { number: 1, createdAt: now },
            body: {
              atlas_doc_format: { value: JSON.stringify(client.createPage.mock.calls[0]![0].body) },
            },
          }
        : { results: [], _links: {} },
      now,
    ),
  );
  const graph = new TeamworkGraphCollector({
    queryHierarchy: async ({ issueAri }) => ({
      state: 'available',
      collectedAt: now,
      data: {
        jiraWorkItemHierarchy: {
          pageInfo: { hasNextPage: false },
          edges:
            graphIsReady && issueAri.endsWith(`/${blockedIssueId}`)
              ? [
                  {
                    node: {
                      __typename: 'JiraWorkItem',
                      id: `ari:cloud:jira:${cloudId}:issue/${blocking.id}`,
                      key: blocking.key,
                      issueId: blocking.id,
                      summary: 'Dependency',
                      webUrl: `${siteUrl}/browse/${blocking.key}`,
                      status: { name: 'To Do', statusCategory: { key: 'new', name: 'To Do' } },
                    },
                  },
                ]
              : [],
        },
      },
    }),
  });
  const collector = new JiraReleaseCollector(jira);
  const release = { kind: 'version' as const, id: result.releaseId };
  const page = await collector.releaseIssues('100', release, 2);
  const confluence = await collectReleaseConfluence(
    collector,
    new ConfluenceCollector(transport, () => 'connected'),
    '100',
    release,
    cloudId,
  );
  return evaluateReleaseRisk(
    assembleReleaseContext(page, {
      confluence: toConfluenceSourceResult(confluence),
      teamworkGraph: toTeamworkGraphSourceResult(
        await graph.collectForRelease(page.issues, cloudId, false),
      ),
    }),
  );
}

describe('the demo release under the real collectors and rules', () => {
  it('shows exactly four findings and the promised score', async () => {
    const report = await score('77');
    expect(report.deductions.map((item) => [item.ruleId, item.amount]).sort()).toEqual([
      ['decision-superseded', 15],
      [DEPENDENCY_READINESS_RULE_ID, 20],
      ['missing-acceptance-criteria', 5],
      ['unresolved-release-blocker', 25],
    ]);
    expect(report.confidenceScore).toBe(DEMO_SCORE);
  });

  it('loses only the decision finding without the page', async () => {
    const report = await score(undefined);
    expect(report.confidenceScore).toBe(DEMO_SCORE_WITHOUT_PAGE);
  });

  it('does not count a link that Teamwork Graph has not picked up, and says so', async () => {
    const report = await score('77', false);
    expect(report.confidenceScore).toBe(55);
    expect(
      report.notEvaluatedItems.some((item) => item.ruleId === DEPENDENCY_READINESS_RULE_ID),
    ).toBe(true);
  });
});

describe('demo transport', () => {
  const answer = (status: number, body: unknown = {}) => ({
    ok: status < 400,
    status,
    json: async () => body,
  });
  beforeEach(() => {
    requestJira.mockReset();
    requestConfluence.mockReset();
  });

  it('can only create, as the user', async () => {
    requestJira.mockResolvedValue(answer(201, { id: '5', key: 'PAY-5' }));
    requestConfluence.mockResolvedValue(answer(200, { id: '6' }));
    await demoClient.permissions('100');
    await demoClient.issueTypes('100');
    await demoClient.fields('100', '3');
    await demoClient.linkTypes();
    await demoClient.spaces();
    expect(
      [...requestJira.mock.calls, ...requestConfluence.mock.calls].map((c) => c[1]?.method),
    ).toEqual(Array(5).fill(undefined));
    requestJira.mockClear();
    requestConfluence.mockClear();

    await demoClient.createPage({ spaceId: '77', title: 'T', body: { type: 'doc' } });
    await demoClient.createRelease({ projectId: '100', name: 'N', description: 'D' });
    await demoClient.createIssue({ summary: 'S' });
    await demoClient.createLink({ typeId: '10', blockingIssueId: '2', blockedIssueId: '1' });
    expect(
      [...requestConfluence.mock.calls, ...requestJira.mock.calls].map(([path, options]) => [
        options.method,
        path,
      ]),
    ).toEqual([
      ['POST', '/wiki/api/v2/pages'],
      ['POST', '/rest/api/3/version'],
      ['POST', '/rest/api/3/issue'],
      ['POST', '/rest/api/3/issueLink'],
    ]);
    expect(JSON.parse(requestJira.mock.calls[2]![1].body)).toEqual({
      type: { id: '10' },
      inwardIssue: { id: '2' },
      outwardIssue: { id: '1' },
    });
    expect(asApp).not.toHaveBeenCalled();
  });

  it('is the only backend file that writes to Jira or Confluence', () => {
    const files = readdirSync('src/backend', { recursive: true, encoding: 'utf8' })
      .filter((name) => name.endsWith('.ts'))
      .map((name) => join('src/backend', name));
    const source = (name: string) => readFileSync(name, 'utf8');
    for (const name of files)
      expect(source(name)).not.toMatch(/method:\s*['"](?:PUT|PATCH|DELETE)/);
    const posting = files.filter(
      (name) => /requestJira|requestConfluence/.test(source(name)) && /'POST'/.test(source(name)),
    );
    expect(posting.map((name) => name.split(/[\\/]/).at(-1)).sort()).toEqual([
      'demo.client.ts',
      'jira.client.ts',
    ]);
    // jira.client.ts posts search queries only.
    expect(source('src/backend/collectors/jira.client.ts').match(/'POST'/g)).toHaveLength(2);
    for (const name of files.filter((item) => /[\\/]rovo[\\/]/.test(item)))
      expect(source(name)).not.toMatch(/\/demo/);
  });

  it.each([
    [400, 'rejected'],
    [401, 'denied'],
    [403, 'denied'],
    [404, 'denied'],
    [408, 'uncertain'],
    [409, 'rejected'],
    [429, 'rate-limited'],
    [500, 'uncertain'],
  ])('reports status %i as %s after one attempt', async (status, reason) => {
    requestJira.mockResolvedValue(answer(status));
    expect(await demoClient.createIssue({})).toEqual({ ok: false, reason });
    expect(requestJira).toHaveBeenCalledTimes(1);
  });

  it('treats a lost answer or a missing ID as uncertain', async () => {
    requestJira.mockRejectedValueOnce(new Error('socket'));
    expect(await demoClient.createIssue({})).toEqual({ ok: false, reason: 'uncertain' });
    requestJira.mockResolvedValueOnce(answer(201, { id: 'x' }));
    expect(await demoClient.createIssue({})).toEqual({ ok: false, reason: 'uncertain' });
  });

  it('lists spaces by name and says when there are more', async () => {
    requestConfluence.mockResolvedValue(
      answer(200, {
        results: [
          { id: '2', name: 'Zed' },
          { id: '1', name: 'Alpha' },
          { id: 'bad', name: 'X' },
        ],
        _links: { next: '/wiki/api/v2/spaces?cursor=x' },
      }),
    );
    expect(await demoClient.spaces()).toEqual({
      spaces: [
        { id: '1', name: 'Alpha' },
        { id: '2', name: 'Zed' },
      ],
      more: true,
    });
    requestConfluence.mockResolvedValue(answer(403));
    expect(await demoClient.spaces()).toBeUndefined();
  });
});

describe('demo resolver', () => {
  const context = { accountId: 'user-1', cloudId, extension: { project: { id: '100' } } };

  it('takes the user to assign from Forge, never from the request', async () => {
    const { service, client } = setup();
    client.fields.mockResolvedValue([...usable, field('assignee')]);
    const handlers = createDemoHandlers(service, vi.fn());
    await handlers.createDemoData({
      payload: { confirmed: true, accountId: 'someone-else' },
      context: { ...context, accountId: 'user-1' },
    });
    expect(client.createIssue.mock.calls[0]![0].assignee).toEqual({ accountId: 'user-1' });
  });

  it('requires confirmation and a valid space, and takes the project from Forge only', async () => {
    const { service, writes, client } = setup();
    const handlers = createDemoHandlers(service, vi.fn());
    for (const payload of [{}, { confirmed: 'true' }, { confirmed: true, spaceId: '../1' }])
      expect(await handlers.createDemoData({ payload, context })).toMatchObject({
        ok: false,
        error: { code: 'INVALID_INPUT' },
      });
    expect(writes()).toBe(0);
    await handlers.createDemoData({ payload: { confirmed: true, projectId: '999' }, context });
    expect(client.createRelease.mock.calls[0]![0].projectId).toBe('100');
    expect(client.createPage).not.toHaveBeenCalled();
  });

  it('logs codes and counts only', async () => {
    const { service } = setup();
    const log = vi.fn<(line: string) => void>();
    const handlers = createDemoHandlers(service, log);
    await handlers.checkDemoData({ payload: {}, context });
    await handlers.createDemoData({ payload: { confirmed: true, spaceId: '77' }, context });
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      { event: 'demo_data', action: 'check', state: 'ready' },
      { event: 'demo_data', action: 'create', state: 'created', items: 7 },
    ]);
  });

  it('lets Forge show its consent prompt', async () => {
    const { service, client } = setup();
    const consent = Object.assign(new Error('consent'), { name: 'NEEDS_AUTHENTICATION_ERR' });
    client.permissions.mockRejectedValue(consent);
    const handlers = createDemoHandlers(service, vi.fn());
    await expect(handlers.checkDemoData({ payload: {}, context })).rejects.toBe(consent);
  });
});
