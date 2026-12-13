import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import type { TeamworkGraphReader } from '../../src/backend/collectors/teamworkGraph.client';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { JiraReleaseCollector } from '../../src/backend/collectors/jira.collector';
import { TeamworkGraphCollector } from '../../src/backend/collectors/teamworkGraph.collector';
import { createContextHandlers } from '../../src/backend/resolvers/context.resolver';
import { AppError } from '../../src/backend/utils/errors';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
  toTeamworkGraphSourceResult,
} from '../../src/shared/context/releaseContext';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import type { ApiResult } from '../../src/shared/types/api';
import { makeConfluence, pageData, reply } from '../fixtures/confluence';
import { document, pageUrl, siteUrl, textLink } from '../fixtures/descriptions';
import { issue as rawIssue, makeJira } from '../fixtures/jira';

vi.mock('@forge/llm', () => ({ chat: vi.fn(), ForgeLlmError: class extends Error {} }));
vi.mock('@forge/api', () => ({
  default: { asUser: vi.fn(), asApp: vi.fn() },
  getAppContext: vi.fn(),
  route: vi.fn(),
}));

const { COLLECTION_LIMIT_MS, createReleaseReport } =
  await import('../../src/backend/rovo/releaseReport');

const siteId = 'cloud-12345678';
const context = {
  principal: { accountId: 'user-1' },
  installContext: `ari:cloud:jira::site/${siteId}`,
};
const ask = { project: 'Atlas Payments', release: 'Payments 4.2' };

const emptyGraph = (): TeamworkGraphReader => ({
  queryHierarchy: vi.fn().mockResolvedValue({
    state: 'available',
    collectedAt: '2026-12-12T12:00:00.000Z',
    data: { jiraWorkItemHierarchy: { pageInfo: { hasNextPage: false }, edges: [] } },
  }),
});

/** One labelled blocker that references a superseded decision page, and one plain issue. */
function setup() {
  const jira = makeJira();
  vi.mocked(jira.search).mockResolvedValue({
    isLast: true,
    issues: [
      {
        ...rawIssue,
        fields: {
          ...rawIssue.fields,
          labels: ['release-blocker'],
          resolution: null,
          description: document(textLink(pageUrl('123'))),
        },
      },
      { ...rawIssue, id: '102', key: 'PAY-2', fields: { ...rawIssue.fields, description: null } },
    ],
  });
  const transport = makeConfluence();
  vi.mocked(transport.read).mockImplementation(async (kind) =>
    reply(
      kind === 'page'
        ? { ...pageData, title: '[Superseded] Refund policy' }
        : { results: [], _links: {} },
    ),
  );
  const graph = emptyGraph();
  const collector = new JiraReleaseCollector(jira);
  const confluence = new ConfluenceCollector(transport, () => 'connected');
  const teamworkGraph = new TeamworkGraphCollector(graph);
  const log = vi.fn<(line: string) => void>();
  const aiPanelAvailable = vi.fn(() => true);
  const remainingMs = vi.fn<() => number | undefined>(() => 54_900);
  const run = createReleaseReport(
    { jira, collector, confluence, teamworkGraph },
    { aiPanelAvailable, remainingMs, log },
  );
  const facts = () => JSON.parse(log.mock.calls.at(-1)![0]) as Record<string, unknown>;
  return {
    jira,
    transport,
    graph,
    collector,
    confluence,
    teamworkGraph,
    log,
    aiPanelAvailable,
    remainingMs,
    run,
    facts,
  };
}

const data = <T>(result: ApiResult<T>): T => {
  if (!result.ok) throw new Error(result.error.code);
  return result.data;
};

let errors: MockInstance<typeof console.error>;
beforeEach(() => {
  errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  errors.mockRestore();
});

describe('Rovo release report', () => {
  it('gives the same score and deductions as the panel', async () => {
    const test = setup();
    const result = await test.run(ask, context);

    // The panel's path: its own resolver calls, then the shared assembly and rules.
    const handlers = createContextHandlers(test.collector, test.confluence, test.teamworkGraph);
    const request = {
      payload: { release: { kind: 'version', id: '42' } },
      context: {
        accountId: 'user-1',
        cloudId: siteId,
        extension: { project: { id: '100' } },
      },
    };
    const panel = evaluateReleaseRisk(
      assembleReleaseContext(data(await handlers.getReleaseIssues(request)), {
        confluence: toConfluenceSourceResult(
          data(await handlers.getReleaseConfluencePages(request)),
        ),
        teamworkGraph: toTeamworkGraphSourceResult(
          data(await handlers.getReleaseDependencies(request)),
        ),
      }),
    );

    expect(result.state).toBe('report');
    expect(panel.deductions.map((item) => item.ruleId)).toEqual(
      expect.arrayContaining(['unresolved-release-blocker', 'decision-superseded']),
    );
    expect(result.message).toContain(`**${panel.confidenceScore} / 100.`);
    const points = [...result.message.matchAll(/^\d\. \*\*\w+ \(−(\d+)\)/gm)].map((match) =>
      Number(match[1]),
    );
    // The two issues without acceptance criteria share one line; the points still add up.
    expect(points).toEqual([25, 15, 10]);
    expect(points.reduce((sum, item) => sum + item, 0)).toBe(panel.totalDeductions);
    expect(result.message).toContain(`(${siteUrl}/browse/PAY-1)`);
  });

  it('logs codes, counts and timings only', async () => {
    const test = setup();
    await test.run(ask, context);
    expect(test.log).toHaveBeenCalledTimes(1);
    expect(test.facts()).toMatchObject({
      event: 'rovo_report',
      state: 'report',
      siteId: true,
      issues: 2,
      confluence: 'available',
      dependencies: 'available',
      links: true,
    });
    expect(test.log.mock.calls[0]![0]).not.toMatch(/PAY|Payments|Refund|user-1|cloud-1|atlassian/);
  });

  it('reports in every environment, and mentions the AI panel only where it is on', async () => {
    const test = setup();
    expect((await test.run(ask, context)).message).toContain('Run them in the ContextGuard panel.');
    test.aiPanelAvailable.mockReturnValue(false);
    const production = await test.run(ask, context);
    expect(production.state).toBe('report');
    expect(production.message).not.toContain('AI claim candidates');
  });

  it.each([
    ['no project', {}, 'needs-project', 'Which Jira project'],
    ['an unknown release', { project: 'PAY', release: 'v9' }, 'needs-release', '- Payments 4.2'],
  ])('asks, without a score or an issue read, for %s', async (_, payload, state, text) => {
    const test = setup();
    const result = await test.run(payload, context);
    expect(result.state).toBe(state);
    expect(result.message).toContain(text);
    expect(result.message).toContain('No release was assessed.');
    expect(result.message).not.toContain('/ 100');
    expect(test.jira.search).not.toHaveBeenCalled();
  });

  it('uses the project of the issue the chat was opened on', async () => {
    const test = setup();
    const payload = { context: { jira: { projectKey: 'PAY', issueKey: 'PAY-1' } } };
    const result = await test.run(payload, context);
    expect(result.state).toBe('report');
    expect(result.message).toContain('You did not name a release');
    expect(test.facts()).toMatchObject({ jiraContext: true });
  });

  it('takes the site from the installation, never from the payload', async () => {
    const test = setup();
    const payload = { ...ask, context: { cloudId: siteId } };
    const result = await test.run(payload, { principal: { accountId: 'user-1' } });
    expect(test.facts()).toMatchObject({ siteId: false, dependencies: 'error' });
    expect(result.message).toContain('cross-release dependencies (could not be read)');
    expect(test.graph.queryHierarchy).not.toHaveBeenCalled();
  });

  it('gives no score for a release without visible issues', async () => {
    const test = setup();
    vi.mocked(test.jira.search).mockResolvedValue({ issues: [], isLast: true });
    const result = await test.run(ask, context);
    expect(result.state).toBe('no-issues');
    expect(result.message).not.toContain('/ 100');
  });

  it('checks project access before reading issues', async () => {
    const test = setup();
    vi.mocked(test.jira.permissions).mockResolvedValue({
      permissions: { BROWSE_PROJECTS: { havePermission: false } },
    });
    const result = await test.run(ask, context);
    expect(result.state).toBe('failed');
    expect(result.message).toContain("don't have permission");
    expect(test.jira.search).not.toHaveBeenCalled();
  });

  it.each([
    [new AppError('RATE_LIMITED', 'raw detail'), 'too many requests'],
    [new Error('raw detail'), 'Jira could not be read'],
  ])('reports a Jira failure with fixed wording and no score', async (error, text) => {
    const test = setup();
    vi.mocked(test.jira.search).mockRejectedValue(error);
    const result = await test.run(ask, context);
    expect(result.state).toBe('failed');
    expect(result.message).toContain(text);
    expect(result.message).not.toMatch(/raw detail|\/ 100/);
    expect(test.log.mock.calls[0]![0]).not.toContain('raw detail');
  });

  it("lets Forge's consent error through so the user is prompted", async () => {
    const test = setup();
    const consent = Object.assign(new Error('x'), { name: 'NEEDS_AUTHENTICATION_ERR' });
    vi.mocked(test.jira.searchProjects).mockRejectedValue(consent);
    await expect(test.run(ask, context)).rejects.toBe(consent);
    expect(test.facts()).toMatchObject({ state: 'failed', code: 'needs-consent' });
  });

  it('keeps the Jira result when both other sources and the site lookup fail', async () => {
    const test = setup();
    vi.mocked(test.transport.read).mockRejectedValue(new Error('raw detail'));
    vi.mocked(test.graph.queryHierarchy).mockRejectedValue(new Error('raw detail'));
    vi.mocked(test.jira.serverInfo).mockRejectedValue(new AppError('UPSTREAM_ERROR', 'raw'));
    const result = await test.run(ask, context);
    expect(result.state).toBe('report');
    expect(result.message).toContain('Unresolved release blocker: PAY-1');
    expect(result.message).toContain('Confluence pages (could not be read)');
    expect(result.message).toContain('cross-release dependencies (could not be read)');
    expect(result.message).not.toMatch(/raw detail|https?:/);
  });

  it('stops waiting for slow sources and says so', async () => {
    vi.useFakeTimers();
    const test = setup();
    vi.mocked(test.transport.read).mockReturnValue(new Promise(() => undefined));
    const pending = test.run(ask, context);
    await vi.advanceTimersByTimeAsync(COLLECTION_LIMIT_MS);
    const result = await pending;
    expect(result.state).toBe('report');
    expect(result.message).toContain('Confluence pages (took too long)');
    expect(result.message).toContain('Unresolved release blocker: PAY-1');
  });

  it('gives no score when Jira itself is too slow, leaving time to reply', async () => {
    vi.useFakeTimers();
    const test = setup();
    test.remainingMs.mockReturnValue(30_000);
    vi.mocked(test.jira.search).mockReturnValue(new Promise(() => undefined));
    const pending = test.run(ask, context);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await pending).toMatchObject({ state: 'timed-out' });
  });

  it('reads at most two pages of issues and says the rest were not checked', async () => {
    const test = setup();
    let next = 0;
    vi.mocked(test.jira.search).mockImplementation(async () => ({
      issues: [{ ...rawIssue, id: String(200 + next), key: `PAY-${200 + next}` }],
      isLast: false,
      nextPageToken: `t${++next}`,
    }));
    const result = await test.run(ask, context);
    expect(test.facts()).toMatchObject({ issues: 2 });
    expect(result.message).toContain('Jira issues after the first 2');
  });

  it.each([
    [1, 'available', false],
    [2, 'partial', true],
  ])(
    'when a dependency query fails %i time(s), coverage is %s',
    async (failures, state, disclosed) => {
      const info = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      try {
        const test = setup();
        for (let i = 0; i < failures; i++)
          vi.mocked(test.graph.queryHierarchy).mockResolvedValueOnce({
            state: 'failed',
            reason: 'graphql-error',
            attemptedAt: '2026-12-12T12:00:00.000Z',
          });
        const result = await test.run(ask, context);
        expect(result.state).toBe('report');
        expect(test.facts()).toMatchObject({ dependencies: state });
        expect(result.message.includes('some dependencies')).toBe(disclosed);
      } finally {
        info.mockRestore();
      }
    },
  );

  it('reports a dependency from Jira links, and says so, when Teamwork Graph is down', async () => {
    const info = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      const test = setup();
      vi.mocked(test.graph.queryHierarchy).mockResolvedValue({
        state: 'failed',
        reason: 'graphql-error',
        attemptedAt: '2026-12-12T12:00:00.000Z',
      });
      vi.mocked(test.jira.search).mockResolvedValue({
        isLast: true,
        issues: [
          {
            ...rawIssue,
            fields: {
              ...rawIssue.fields,
              issuelinks: [
                {
                  id: '501',
                  type: { id: '10000', name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
                  inwardIssue: {
                    id: '901',
                    key: 'PLAT-9',
                    fields: {
                      summary: 'Fraud check',
                      status: { name: 'To Do', statusCategory: { key: 'new' } },
                    },
                  },
                },
              ],
            },
          },
        ],
      });
      const result = await test.run(ask, context);
      expect(test.facts()).toMatchObject({ dependencies: 'partial' });
      expect(result.message).toContain('Dependency not ready: PLAT-9: Fraud check');
      expect(result.message).toContain(`${siteUrl}/browse/PLAT-9`);
      expect(result.message).toContain(
        'Teamwork Graph dependencies (Jira issue links were used instead)',
      );
    } finally {
      info.mockRestore();
    }
  });
});
