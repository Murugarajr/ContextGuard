import { describe, expect, it, vi } from 'vitest';
import type { JiraVersion } from '../../src/backend/collectors/jira.types';
import {
  containsWhole,
  MAX_CHOICES,
  MAX_VERSION_PAGES,
  resolveRelease,
} from '../../src/backend/rovo/resolveRelease';
import { AppError } from '../../src/backend/utils/errors';
import { makeJira } from '../fixtures/jira';

const version = (id: string, name: string, extra: Partial<JiraVersion> = {}): JiraVersion => ({
  id,
  name,
  projectId: 100,
  released: false,
  ...extra,
});

function jiraWith(versions: JiraVersion[]) {
  const jira = makeJira();
  vi.mocked(jira.versions).mockResolvedValue({ values: versions, isLast: true, startAt: 0 });
  return jira;
}
const projects = (...values: [string, string, string][]) => ({
  values: values.map(([id, key, name]) => ({ id, key, name })),
  isLast: true,
});

describe('containsWhole', () => {
  it.each([
    ['payments v4.2', 'v4.2', true],
    ['payments v4.2', '4.2', true],
    ['payments v4.2 (eu)', '4.2', true],
    ['payments v4.20', '4.2', false],
    ['payments v4.2.1', 'v4.2', false],
    ['payments v14.2', '4.2', false],
    ['payments v1.4.2', '4.2', false],
    ['atlas payments', 'pay', false],
    ['v4.20 and v4.2', 'v4.2', true],
    ['payments', '', false],
  ])('"%s" contains "%s": %s', (name, part, expected) => {
    expect(containsWhole(name, part)).toBe(expected);
  });
});

describe('project matching', () => {
  it.each(['PAY', 'pay', 'Atlas Payments', '  atlas   payments '])(
    'accepts an exact key or name: "%s"',
    async (project) => {
      const jira = jiraWith([version('42', 'v4.2')]);
      expect(await resolveRelease(jira, { project, release: 'v4.2' })).toMatchObject({
        state: 'resolved',
        project: { id: '100', key: 'PAY', name: 'Atlas Payments' },
        release: { kind: 'version', id: '42' },
      });
    },
  );

  it('prefers an exact key over other matches', async () => {
    const jira = jiraWith([version('42', 'v4.2')]);
    vi.mocked(jira.searchProjects).mockResolvedValue(
      projects(['7', 'PAYROLL', 'Pay'], ['100', 'PAY', 'Atlas Payments']),
    );
    expect(await resolveRelease(jira, { project: 'pay', release: 'v4.2' })).toMatchObject({
      project: { id: '100' },
    });
  });

  it('accepts a partial name only when it is the single complete result', async () => {
    const jira = jiraWith([version('42', 'v4.2')]);
    expect(await resolveRelease(jira, { project: 'Atlas', release: 'v4.2' })).toMatchObject({
      state: 'resolved',
    });
    vi.mocked(jira.searchProjects).mockResolvedValue({
      ...projects(['100', 'PAY', 'Atlas Payments']),
      isLast: false,
    });
    expect(await resolveRelease(jira, { project: 'Atlas', release: 'v4.2' })).toMatchObject({
      state: 'needs-project',
      reason: 'ambiguous',
    });
  });

  it('asks when several projects match, with capped choices and no version read', async () => {
    const jira = makeJira();
    vi.mocked(jira.searchProjects).mockResolvedValue(
      projects(
        ...Array.from({ length: 8 }, (_, i): [string, string, string] => [
          String(i + 1),
          `AT${i}`,
          `Atlas ${i}`,
        ]),
      ),
    );
    const result = await resolveRelease(jira, { project: 'Atlas', release: 'v4.2' });
    expect(result).toMatchObject({ state: 'needs-project', reason: 'ambiguous', asked: 'Atlas' });
    expect('choices' in result && result.choices).toHaveLength(MAX_CHOICES);
    expect(jira.versions).not.toHaveBeenCalled();
  });

  it('does not fall back to the open project when the named one is not found', async () => {
    const jira = makeJira();
    vi.mocked(jira.searchProjects).mockResolvedValue(projects());
    expect(await resolveRelease(jira, { project: 'Secret', contextProject: 'PAY' })).toMatchObject({
      state: 'needs-project',
      reason: 'not-found',
      choices: [],
    });
    expect(jira.project).not.toHaveBeenCalled();
  });

  it('uses the open project when none is named', async () => {
    const jira = jiraWith([version('42', 'v4.2')]);
    expect(await resolveRelease(jira, { contextProject: 'PAY' })).toMatchObject({
      state: 'resolved',
      project: { id: '100', key: 'PAY', name: 'PAY' },
    });
    expect(jira.project).toHaveBeenCalledWith('PAY');
    expect(jira.searchProjects).not.toHaveBeenCalled();
  });

  it.each([undefined, '', 'PAY/../x', 'a b', 42, { key: 'PAY' }])(
    'asks for a project when the open one is unusable: %s',
    async (contextProject) => {
      const jira = makeJira();
      expect(await resolveRelease(jira, { contextProject })).toMatchObject({
        state: 'needs-project',
        reason: 'missing',
      });
      expect(jira.project).not.toHaveBeenCalled();
    },
  );

  it('asks when the open project is not visible, but reports other Jira failures', async () => {
    const jira = makeJira();
    vi.mocked(jira.project).mockRejectedValue(new AppError('NOT_FOUND', 'hidden'));
    expect(await resolveRelease(jira, { contextProject: 'PAY' })).toMatchObject({
      state: 'needs-project',
      reason: 'missing',
    });
    vi.mocked(jira.project).mockRejectedValue(new AppError('RATE_LIMITED', 'slow'));
    await expect(resolveRelease(jira, { contextProject: 'PAY' })).rejects.toMatchObject({
      code: 'RATE_LIMITED',
    });
  });

  it('ignores over-long and non-text project input', async () => {
    const jira = makeJira();
    for (const project of ['x'.repeat(101), 7, null, '\u0000\u200b'])
      expect(await resolveRelease(jira, { project })).toMatchObject({ reason: 'missing' });
    expect(jira.searchProjects).not.toHaveBeenCalled();
  });
});

describe('project named inside the release', () => {
  const mobile = [version('1', 'Version 1.0')];
  const ask = (release: string, found: ReturnType<typeof projects>, contextProject?: string) => {
    const jira = jiraWith(mobile);
    vi.mocked(jira.searchProjects).mockResolvedValue(found);
    return { jira, result: resolveRelease(jira, { release, contextProject }) };
  };

  it.each(['Mobile Dev Version 1.0', 'mobile  dev version 1.0', 'MOBL Version 1.0'])(
    'finds the project in "%s" with one search',
    async (release) => {
      const { jira, result } = ask(
        release,
        projects(['7', 'MOB', 'Mobile Application'], ['8', 'MOBL', 'Mobile Dev']),
      );
      expect(await result).toMatchObject({
        state: 'resolved',
        project: { id: '8', key: 'MOBL' },
        release: { id: '1' },
        assumed: false,
      });
      expect(jira.searchProjects).toHaveBeenCalledTimes(1);
    },
  );

  it('prefers the longest project name', async () => {
    const { result } = ask(
      'Mobile Dev Version 1.0',
      projects(['7', 'MOB', 'Mobile'], ['8', 'MOBL', 'Mobile Dev']),
    );
    expect(await result).toMatchObject({ project: { id: '8' } });
  });

  it.each([
    ['a partial project name', projects(['8', 'MOBL', 'Mobile Development'])],
    [
      'two projects with the same name',
      projects(['8', 'A', 'Mobile Dev'], ['9', 'B', 'Mobile Dev']),
    ],
    ['no visible project', projects()],
    ['an incomplete search', { ...projects(['8', 'MOBL', 'Mobile Dev']), isLast: false }],
  ])('asks for the project on %s', async (_, found) => {
    const { jira, result } = ask('Mobile Dev Version 1.0', found);
    expect(await result).toMatchObject({ state: 'needs-project', reason: 'missing' });
    expect(jira.versions).not.toHaveBeenCalled();
  });

  it('does not search for a single word or when a project page is open', async () => {
    const single = ask('v1.0', projects(['8', 'MOBL', 'Mobile Dev']));
    expect(await single.result).toMatchObject({ reason: 'missing' });
    expect(single.jira.searchProjects).not.toHaveBeenCalled();
    const open = ask('Version 1.0', projects(), 'PAY');
    expect(await open.result).toMatchObject({ project: { key: 'PAY' } });
    expect(open.jira.searchProjects).not.toHaveBeenCalled();
  });
});

describe('release matching', () => {
  const all = [
    version('1', 'Atlas Payments v4.2'),
    version('2', 'Atlas Payments v4.20'),
    version('3', 'Atlas Payments v4.1', { released: true }),
    version('4', 'Atlas Payments v4.0', { released: true, archived: true }),
  ];
  const ask = (release: unknown, versions = all) =>
    resolveRelease(jiraWith(versions), { project: 'PAY', release });

  it('matches an exact name, a released version and a unique partial name', async () => {
    expect(await ask('atlas payments V4.2')).toMatchObject({ release: { id: '1' } });
    expect(await ask('v4.1')).toMatchObject({ release: { id: '3' }, assumed: false });
    expect(await ask('4.2')).toMatchObject({ release: { id: '1' }, assumed: false });
  });

  it('matches a short version name when the user includes the project name or key', async () => {
    const versions = [version('1', 'v4.2'), version('2', 'v4.3')];
    expect(await ask('Atlas Payments v4.2', versions)).toMatchObject({ release: { id: '1' } });
    expect(await ask('PAY v4.3', versions)).toMatchObject({ release: { id: '2' } });
  });

  it('asks when a partial name fits several versions', async () => {
    expect(await ask('Atlas')).toMatchObject({
      state: 'needs-release',
      reason: 'ambiguous',
      choices: [
        { name: 'Atlas Payments v4.2', status: 'Unreleased' },
        { name: 'Atlas Payments v4.20', status: 'Unreleased' },
        { name: 'Atlas Payments v4.1', status: 'Released' },
      ],
    });
  });

  it('never matches an archived version, and offers unreleased ones instead', async () => {
    expect(await ask('v4.0')).toMatchObject({
      state: 'needs-release',
      reason: 'not-found',
      asked: 'v4.0',
      choices: [{ name: 'Atlas Payments v4.2' }, { name: 'Atlas Payments v4.20' }],
    });
  });

  it('assumes the only unreleased version, and asks when there are several', async () => {
    expect(await ask(undefined, [all[0]!, all[2]!])).toMatchObject({
      state: 'resolved',
      release: { id: '1' },
      assumed: true,
    });
    expect(await ask(undefined)).toMatchObject({ state: 'needs-release', reason: 'missing' });
  });

  it('says when the project has no active versions', async () => {
    expect(await ask('v4.2', [all[3]!])).toMatchObject({ reason: 'none-exist', choices: [] });
  });

  it('reads further version pages', async () => {
    const jira = makeJira();
    vi.mocked(jira.versions)
      .mockResolvedValueOnce({ values: [all[1]!], isLast: false, startAt: 0 })
      .mockResolvedValueOnce({ values: [all[0]!], isLast: true, startAt: 1 });
    expect(await resolveRelease(jira, { project: 'PAY', release: 'v4.2' })).toMatchObject({
      release: { id: '1' },
    });
    expect(jira.versions).toHaveBeenLastCalledWith('100', 1);
  });

  it('accepts only exact names when the version list is incomplete', async () => {
    const jira = makeJira();
    vi.mocked(jira.versions).mockImplementation(async (_, startAt) => ({
      values: [version(String(startAt + 1), `Atlas Payments v${startAt + 1}.0`)],
      isLast: false,
      startAt,
    }));
    const request = (release?: string) => resolveRelease(jira, { project: 'PAY', release });
    expect(await request('v2.0')).toMatchObject({ reason: 'ambiguous' });
    expect(await request('Atlas Payments v2.0')).toMatchObject({ release: { id: '2' } });
    expect(await request()).toMatchObject({ reason: 'missing' });
    expect(jira.versions).toHaveBeenCalledTimes(3 * MAX_VERSION_PAGES);
  });
});
