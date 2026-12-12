import type { ReleaseSelection } from '../../shared/types/release';
import type { JiraReader, JiraVersion } from '../collectors/jira.types';
import { AppError } from '../utils/errors';

/** Jira returns 50 versions per page; beyond this many pages the list counts as incomplete. */
export const MAX_VERSION_PAGES = 4;
export const MAX_CHOICES = 5;
const MAX_INPUT_LENGTH = 100;

export type ResolvedProject = { id: string; key: string; name: string };
export type ReleaseChoice = { name: string; status: 'Released' | 'Unreleased' };

export type ReleaseResolution =
  | {
      state: 'resolved';
      project: ResolvedProject;
      release: ReleaseSelection;
      /** True when no release was named and the project has exactly one unreleased version. */
      assumed: boolean;
    }
  | {
      state: 'needs-project';
      reason: 'missing' | 'not-found' | 'ambiguous';
      asked?: string;
      choices: { key: string; name: string }[];
    }
  | {
      state: 'needs-release';
      reason: 'missing' | 'not-found' | 'ambiguous' | 'none-exist';
      project: ResolvedProject;
      asked?: string;
      choices: ReleaseChoice[];
    };

export type ReleaseRequest = {
  /** Model-supplied text. Used only for matching, never for authorization or JQL. */
  project?: unknown;
  release?: unknown;
  /** Project the chat was opened on. Only a pointer: Jira decides whether the user can see it. */
  contextProject?: unknown;
};

/** Lowercase with single spaces, so comparison ignores case and spacing only. */
const normal = (value: string): string => value.trim().replace(/\s+/g, ' ').toLowerCase();

function inputText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const cleaned = value.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim();
  return cleaned && cleaned.length <= MAX_INPUT_LENGTH ? cleaned : undefined;
}

/**
 * Whether `name` contains `part` as a whole word or version number: "4.2" is in "Payments v4.2"
 * but not in "v4.20", "v4.2.1" or "v14.2". Both values must already be normalized.
 */
export function containsWhole(name: string, part: string): boolean {
  if (!part) return false;
  const startsWithDigit = /^\d/.test(part);
  for (let at = name.indexOf(part); at >= 0; at = name.indexOf(part, at + 1)) {
    const before = name.slice(0, at);
    const after = name.slice(at + part.length);
    const startsCleanly = startsWithDigit ? !/\d\.?$/.test(before) : !/[\p{L}\p{N}]$/u.test(before);
    if (startsCleanly && !/^(?:[\p{L}\p{N}]|\.\d)/u.test(after)) return true;
  }
  return false;
}

/**
 * Rovo sometimes sends "Mobile Dev Version 1.0" as the release and no project. Finds the one
 * visible project whose full name or key starts that text; the longest name wins. One search on
 * the first word is enough, and an incomplete or tied result counts as not found.
 */
async function projectNamedIn(
  jira: JiraReader,
  release: string | undefined,
): Promise<ResolvedProject | undefined> {
  const text = normal(release ?? '');
  const firstWord = text.split(' ')[0]!;
  if (firstWord === text) return undefined;
  const page = await jira.searchProjects(firstWord);
  if (page.isLast !== true) return undefined;
  const named = page.values
    .map((item) => ({
      item,
      length: Math.max(
        0,
        ...[normal(item.name), normal(item.key)]
          .filter((label) => label && text.startsWith(`${label} `))
          .map((label) => label.length),
      ),
    }))
    .filter(({ length }) => length > 0);
  const longest = Math.max(0, ...named.map(({ length }) => length));
  const match = single(named.filter(({ length }) => length === longest))?.item;
  return match && { id: match.id, key: match.key, name: match.name };
}

const inaccessible = (error: unknown): boolean =>
  error instanceof AppError && (error.code === 'NOT_FOUND' || error.code === 'PERMISSION_DENIED');

type ProjectResolution =
  | { project: ResolvedProject }
  | { unresolved: Extract<ReleaseResolution, { state: 'needs-project' }> };

async function resolveProject(
  jira: JiraReader,
  asked: string | undefined,
  contextProject: unknown,
  release: string | undefined,
): Promise<ProjectResolution> {
  const unresolved = (
    reason: 'missing' | 'not-found' | 'ambiguous',
    choices: { key: string; name: string }[] = [],
  ): ProjectResolution => ({
    unresolved: { state: 'needs-project', reason, choices, ...(asked ? { asked } : {}) },
  });

  if (asked) {
    const page = await jira.searchProjects(asked);
    const wanted = normal(asked);
    const exact =
      page.values.find((item) => normal(item.key) === wanted) ??
      single(page.values.filter((item) => normal(item.name) === wanted));
    // A partial match is accepted only when Jira confirms there is no other candidate.
    const match =
      exact ??
      (page.isLast === true &&
      page.values.length === 1 &&
      containsWhole(normal(page.values[0]!.name), wanted)
        ? page.values[0]
        : undefined);
    if (match) return { project: { id: match.id, key: match.key, name: match.name } };
    return page.values.length === 0
      ? unresolved('not-found')
      : unresolved(
          'ambiguous',
          page.values.slice(0, MAX_CHOICES).map(({ key, name }) => ({ key, name })),
        );
  }

  const pointer =
    typeof contextProject === 'string' && /^[A-Za-z0-9_]{1,255}$/.test(contextProject)
      ? contextProject
      : undefined;
  if (!pointer) {
    const project = await projectNamedIn(jira, release);
    return project ? { project } : unresolved('missing');
  }
  try {
    const project = await jira.project(pointer);
    return { project: { id: project.id, key: project.key, name: project.name ?? project.key } };
  } catch (error) {
    if (inaccessible(error)) return unresolved('missing');
    throw error;
  }
}

const single = <T>(items: readonly T[]): T | undefined =>
  items.length === 1 ? items[0] : undefined;

async function activeVersions(jira: JiraReader, projectId: string) {
  const versions = new Map<string, JiraVersion>();
  let startAt = 0;
  for (let request = 0; request < MAX_VERSION_PAGES; request++) {
    const page = await jira.versions(projectId, startAt);
    for (const version of page.values) if (!version.archived) versions.set(version.id, version);
    if (page.isLast) return { versions: [...versions.values()], complete: true };
    if (page.values.length === 0) break;
    startAt = page.startAt + page.values.length;
  }
  return { versions: [...versions.values()], complete: false };
}

const choice = (version: JiraVersion): ReleaseChoice => ({
  name: version.name,
  status: version.released ? 'Released' : 'Unreleased',
});

/** "Atlas Payments v4.2" in project "Atlas Payments" may be a version named just "v4.2". */
function withoutProject(wanted: string, project: ResolvedProject): string | undefined {
  for (const prefix of [normal(project.name), normal(project.key)]) {
    if (wanted.startsWith(`${prefix} `)) return wanted.slice(prefix.length + 1);
  }
  return undefined;
}

/**
 * Finds the one release the user means, or says what to ask. Never guesses: an exact name wins,
 * a partial name must match exactly one version of a fully read list, and anything else returns
 * choices.
 */
export async function resolveRelease(
  jira: JiraReader,
  request: ReleaseRequest,
): Promise<ReleaseResolution> {
  const asked = inputText(request.release);
  const found = await resolveProject(
    jira,
    inputText(request.project),
    request.contextProject,
    asked,
  );
  if ('unresolved' in found) return found.unresolved;
  const { project } = found;

  const { versions, complete } = await activeVersions(jira, project.id);
  const resolved = (version: JiraVersion, assumed: boolean): ReleaseResolution => ({
    state: 'resolved',
    project,
    release: { kind: 'version', id: version.id },
    assumed,
  });
  const unresolved = (
    reason: Extract<ReleaseResolution, { state: 'needs-release' }>['reason'],
    candidates: readonly JiraVersion[],
  ): ReleaseResolution => ({
    state: 'needs-release',
    reason,
    project,
    choices: candidates.slice(0, MAX_CHOICES).map(choice),
    ...(asked ? { asked } : {}),
  });

  if (versions.length === 0) return unresolved('none-exist', []);
  const unreleased = versions.filter((version) => !version.released);
  const suggestions = unreleased.length > 0 ? unreleased : versions;

  if (!asked) {
    const only = complete ? single(unreleased) : undefined;
    return only ? resolved(only, true) : unresolved('missing', suggestions);
  }

  const wanted = normal(asked);
  const names = [wanted, withoutProject(wanted, project)].filter((name): name is string =>
    Boolean(name),
  );
  for (const name of names) {
    const exact = versions.filter((version) => normal(version.name) === name);
    if (exact.length === 1) return resolved(exact[0]!, false);
    if (exact.length > 1) return unresolved('ambiguous', exact);
  }
  for (const name of names) {
    const partial = versions.filter((version) => containsWhole(normal(version.name), name));
    if (partial.length === 1 && complete) return resolved(partial[0]!, false);
    if (partial.length > 0) return unresolved('ambiguous', partial);
  }
  return unresolved('not-found', suggestions);
}
