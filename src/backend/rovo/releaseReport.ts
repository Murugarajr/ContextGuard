import { getAppContext } from '@forge/api';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
  toTeamworkGraphSourceResult,
} from '../../shared/context/releaseContext';
import { evaluateReleaseRisk } from '../../shared/risk/engine';
import { plainText, reportMessage, TIMED_OUT } from '../../shared/rovo/reportMessage';
import type { ErrorCode } from '../../shared/types/api';
import type { SourceResult } from '../../shared/types/context';
import { MAX_JIRA_PAGES_FOR_DEPENDENCIES } from '../../shared/types/dependency';
import { isDevelopmentEnvironment } from '../ai/forgeLlmClaimModel';
import type { ConfluenceCollector } from '../collectors/confluence.collector';
import type { JiraReleaseCollector } from '../collectors/jira.collector';
import type { JiraReader } from '../collectors/jira.types';
import type { TeamworkGraphCollector } from '../collectors/teamworkGraph.collector';
import { trustedSiteOrigin } from '../permissions/accessControl';
import { collectReleaseConfluence } from '../resolvers/context.resolver';
import { AppError } from '../utils/errors';
import { resolveRelease, type ReleaseResolution } from './resolveRelease';

/** Rovo stops an action at 55 s. Stop waiting well before that so a partial answer still arrives. */
export const COLLECTION_LIMIT_MS = 40_000;
const REPLY_RESERVE_MS = 10_000;
const NEEDS_AUTHENTICATION = 'NEEDS_AUTHENTICATION_ERR';

export type ReleaseReportState =
  | 'report'
  | 'needs-project'
  | 'needs-release'
  | 'no-issues'
  | 'not-enabled'
  | 'timed-out'
  | 'failed';

export type ReleaseReportResult = { state: ReleaseReportState; message: string };

export type ReleaseReportDependencies = {
  jira: JiraReader;
  collector: JiraReleaseCollector;
  confluence: ConfluenceCollector;
  teamworkGraph: TeamworkGraphCollector;
  isEnabled: () => boolean;
  remainingMs: () => number | undefined;
  log: (line: string) => void;
};

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

class DeadlineError extends Error {}

/** Rejects once the deadline passes. The underlying reads are read-only and simply go unused. */
async function before<T>(deadline: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new DeadlineError()), Math.max(0, deadline - Date.now()));
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** A source that fails or is slow becomes a disclosed gap. It never looks like a clean result. */
async function source<T>(
  deadline: number,
  collect: () => Promise<SourceResult<T>>,
): Promise<SourceResult<T>> {
  try {
    return await before(deadline, collect());
  } catch (error) {
    const code =
      error instanceof DeadlineError
        ? TIMED_OUT
        : object(error).name === NEEDS_AUTHENTICATION
          ? 'authentication-required'
          : 'upstream-error';
    return { state: 'error', code, attemptedAt: new Date().toISOString() };
  }
}

/** The site comes from Forge's installation data, never from the model-adjacent payload. */
function siteIdFrom(context: unknown): string | undefined {
  const { installContext } = object(context);
  return typeof installContext === 'string'
    ? /^ari:cloud:(?:jira|confluence)::site\/([A-Za-z0-9-]+)$/.exec(installContext)?.[1]
    : undefined;
}

const quoted = (value: string | undefined): string => `"${plainText(value ?? '', 100)}"`;

function question(result: Exclude<ReleaseResolution, { state: 'resolved' }>): string {
  if (result.state === 'needs-project') {
    const choices = result.choices
      .map((item) => `- ${plainText(item.name, 80)} (${plainText(item.key, 40)})`)
      .join('\n');
    if (result.reason === 'ambiguous')
      return `No release was assessed. Which project do you mean by ${quoted(result.asked)}?\n\n${choices}`;
    return result.reason === 'not-found'
      ? `No release was assessed. No project matching ${quoted(result.asked)} was found, or you don't have access to it. Which Jira project is the release in?`
      : 'No release was assessed. Which Jira project is the release in? Give its name or key.';
  }
  const project = `${plainText(result.project.name, 80)} (${plainText(result.project.key, 40)})`;
  if (result.reason === 'none-exist')
    return `No release was assessed. ${project} has no active fix versions that you can see.`;
  const choices = result.choices
    .map((item) => `- ${plainText(item.name)} (${item.status})`)
    .join('\n');
  const opening = {
    missing: `Which release in ${project} do you mean?`,
    ambiguous: `${quoted(result.asked)} could match more than one release in ${project}. Which one do you mean?`,
    'not-found': `No release matching ${quoted(result.asked)} was found in ${project}. Did you mean one of these?`,
  }[result.reason];
  return `No release was assessed. ${opening}\n\n${choices}`;
}

const FAILURES: Partial<Record<ErrorCode, string>> = {
  PERMISSION_DENIED: "You don't have permission to read this release in Jira.",
  NOT_FOUND: "This project or release is unavailable, or you don't have access to it.",
  RATE_LIMITED: 'Jira is receiving too many requests. Wait a moment, then ask again.',
};
const FAILED = 'Jira could not be read. Try again, or open the ContextGuard panel.';

/**
 * Read-only Rovo action. Collects one release as the invoking user and returns the panel's own
 * score with a finished reply. Inputs are model-supplied, so they only select what to look up.
 */
export function createReleaseReport(
  required: Pick<ReleaseReportDependencies, 'jira' | 'collector' | 'confluence' | 'teamworkGraph'>,
  overrides: Partial<ReleaseReportDependencies> = {},
) {
  const deps: ReleaseReportDependencies = {
    isEnabled: () => isDevelopmentEnvironment(),
    remainingMs: () => {
      try {
        return getAppContext().invocationRemainingTimeInMillis();
      } catch {
        return undefined;
      }
    },
    log: (line) => console.log(line),
    ...required,
    ...overrides,
  };

  return async (payload: unknown, context: unknown): Promise<ReleaseReportResult> => {
    const startedAt = Date.now();
    const facts: Record<string, string | number | boolean> = {};
    const finish = (state: ReleaseReportState, message: string): ReleaseReportResult => {
      // Closed codes, counts and timings only: no names, keys, IDs, input text or content.
      deps.log(
        JSON.stringify({ event: 'rovo_report', state, ...facts, ms: Date.now() - startedAt }),
      );
      return { state, message };
    };

    if (!deps.isEnabled())
      return finish(
        'not-enabled',
        'ContextGuard is not enabled in this environment. Nothing was read.',
      );

    const remaining = deps.remainingMs();
    const deadline =
      startedAt +
      Math.min(
        COLLECTION_LIMIT_MS,
        remaining === undefined ? COLLECTION_LIMIT_MS : Math.max(0, remaining - REPLY_RESERVE_MS),
      );
    const input = object(payload);
    const jiraContext = object(object(input.context).jira);
    const siteId = siteIdFrom(context);
    facts.jiraContext = jiraContext.projectKey !== undefined;
    facts.siteId = siteId !== undefined;

    try {
      const resolution = await before(
        deadline,
        resolveRelease(deps.jira, {
          project: input.project,
          release: input.release,
          contextProject: jiraContext.projectKey,
        }),
      );
      if (resolution.state !== 'resolved') {
        facts.reason = resolution.reason;
        return finish(resolution.state, question(resolution));
      }
      const { project, release, assumed } = resolution;

      const page = await before(
        deadline,
        deps.collector.releaseIssues(project.id, release, MAX_JIRA_PAGES_FOR_DEPENDENCIES),
      );
      facts.issues = page.issues.length;
      facts.jiraMs = Date.now() - startedAt;
      if (page.issues.length === 0)
        return finish(
          'no-issues',
          `No score for ${plainText(page.release.title)}: it has no Jira issues that you can see.`,
        );

      const [confluence, teamworkGraph, origin] = await Promise.all([
        source(deadline, async () =>
          toConfluenceSourceResult(
            await collectReleaseConfluence(
              deps.collector,
              deps.confluence,
              project.id,
              release,
              siteId,
            ),
          ),
        ),
        source(deadline, async () =>
          toTeamworkGraphSourceResult(
            await deps.teamworkGraph.collectForRelease(page.issues, siteId, page.coverage.hasMore),
          ),
        ),
        // Links are optional: without a trusted site address the reply simply has none.
        before(deadline, deps.jira.serverInfo()).then(
          (info) => {
            const site = trustedSiteOrigin(info);
            return site.ok ? site.origin : undefined;
          },
          () => undefined,
        ),
      ]);

      const releaseContext = assembleReleaseContext(page, { confluence, teamworkGraph });
      const report = evaluateReleaseRisk(releaseContext);
      facts.confluence = confluence.state;
      facts.dependencies = teamworkGraph.state;
      facts.links = origin !== undefined;
      facts.findings = report.findings.length;
      return finish(
        'report',
        reportMessage({
          project,
          release: page.release,
          assumed,
          report,
          sources: releaseContext.sources,
          origin,
        }),
      );
    } catch (error) {
      // Forge shows its consent prompt only when this error is left uncaught.
      if (object(error).name === NEEDS_AUTHENTICATION) {
        facts.code = 'needs-consent';
        finish('failed', '');
        throw error;
      }
      if (error instanceof DeadlineError)
        return finish(
          'timed-out',
          'No release was assessed. Jira took too long to answer. Try again, or open the ContextGuard panel.',
        );
      facts.code = error instanceof AppError ? error.code : 'UNEXPECTED';
      const reason = (error instanceof AppError && FAILURES[error.code]) || FAILED;
      return finish('failed', `No release was assessed. ${reason}`);
    }
  };
}
