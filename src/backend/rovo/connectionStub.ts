import api, { getAppContext, route } from '@forge/api';
import { isDevelopmentEnvironment } from '../ai/forgeLlmClaimModel';

/**
 * Day 1 stub for the Rovo agent: proves that an action is called, which identity arrives, and
 * whether it can read Jira as the invoking user. It returns fixed text and no Jira data, never
 * uses `asApp()`, and is replaced by the release-readiness action once Day 2 is approved.
 */
export type StubRead = 'ok' | 'no-visible-projects' | 'wrong-user' | 'needs-consent' | 'failed';

type ReadResult = { read: StubRead; status?: number; caller?: 'match' | 'mismatch' | 'unknown' };

export type StubDependencies = {
  isEnabled: () => boolean;
  remainingMs: () => number | undefined;
  /** One Jira read as the invoking user; only status, caller ID and a visible/none flag leave it. */
  readAsUser: () => Promise<{
    status: number;
    callerAccountId: string | null;
    anyProject: boolean;
  }>;
  log: (line: string) => void;
};

const NEEDS_AUTHENTICATION = 'NEEDS_AUTHENTICATION_ERR';

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

/** Jira percent-encodes `x-aaccountid` (`712020%3A…`). A malformed value stays raw: a mismatch. */
const decodeAccountId = (header: string | null): string | null => {
  if (header === null) return null;
  try {
    return decodeURIComponent(header);
  } catch {
    return header;
  }
};

const defaults: StubDependencies = {
  isEnabled: () => isDevelopmentEnvironment(),
  remainingMs: () => {
    try {
      return Math.round(getAppContext().invocationRemainingTimeInMillis());
    } catch {
      return undefined;
    }
  },
  readAsUser: async () => {
    const response = await api
      .asUser()
      .requestJira(route`/rest/api/3/project/search?maxResults=1`, {
        headers: { Accept: 'application/json' },
      });
    const body = response.ok ? object(await response.json()) : {};
    return {
      status: response.status,
      callerAccountId: response.headers.get('x-aaccountid'),
      anyProject: Array.isArray(body.values) && body.values.length > 0,
    };
  },
  log: (line) => console.log(line),
};

const MESSAGES: Record<StubRead | 'not-enabled', string> = {
  ok: 'ContextGuard connection check passed: the action ran and read Jira as you. This is a stub; release readiness is not available yet.',
  'no-visible-projects':
    'ContextGuard connection check is inconclusive: Jira answered but showed no projects for you. This is a stub; release readiness is not available yet.',
  'wrong-user':
    'ContextGuard connection check failed: Jira did not answer as you. Nothing was assessed.',
  'needs-consent':
    'ContextGuard connection check failed: the app needs your permission to read Jira.',
  failed: 'ContextGuard connection check failed: Jira could not be read as you.',
  'not-enabled': 'ContextGuard is not enabled in this environment. Nothing was read.',
};

async function check(
  deps: StubDependencies,
  accountId: string | undefined,
): Promise<{ result: ReadResult; consentError?: unknown }> {
  try {
    const { status, callerAccountId: header, anyProject } = await deps.readAsUser();
    const callerAccountId = decodeAccountId(header);
    const caller =
      accountId && callerAccountId
        ? callerAccountId === accountId
          ? 'match'
          : 'mismatch'
        : 'unknown';
    if (status !== 200) return { result: { read: 'failed', status, caller } };
    if (caller === 'mismatch') return { result: { read: 'wrong-user', status, caller } };
    return { result: { read: anyProject ? 'ok' : 'no-visible-projects', status, caller } };
  } catch (error) {
    if (object(error).name === NEEDS_AUTHENTICATION)
      return { result: { read: 'needs-consent' }, consentError: error };
    // The error itself is never logged or returned: it may carry request detail.
    return { result: { read: 'failed' } };
  }
}

export function createConnectionStub(overrides: Partial<StubDependencies> = {}) {
  const deps = { ...defaults, ...overrides };
  return async (payload: unknown, context: unknown) => {
    const startedAt = Date.now();
    const limitMs = deps.remainingMs();
    if (!deps.isEnabled()) return { state: 'not-enabled', message: MESSAGES['not-enabled'] };

    const payloadContext = object(object(payload).context);
    const second = object(context);
    const accountId =
      text(object(second.principal).accountId) ??
      text(second.accountId) ??
      text(payloadContext.accountId);
    const { result, consentError } = await check(deps, accountId);

    // Closed codes, presence flags and timings only: no IDs, names, content or error text.
    deps.log(
      JSON.stringify({
        event: 'rovo_stub',
        read: result.read,
        ...(result.status === undefined ? {} : { status: result.status }),
        ...(result.caller === undefined ? {} : { caller: result.caller }),
        accountId: accountId !== undefined,
        cloudIdInPayload: text(payloadContext.cloudId) !== undefined,
        cloudIdInContext: text(second.cloudId) !== undefined,
        cloudIdInInstallation: text(object(second.installContext).cloudId) !== undefined,
        installContextAri: text(second.installContext) !== undefined,
        jiraContext: payloadContext.jira !== undefined,
        ...(limitMs === undefined ? {} : { limitMs }),
        ms: Date.now() - startedAt,
      }),
    );
    // Forge shows its consent prompt only when this error is left uncaught.
    if (consentError) throw consentError;
    return { state: result.read, message: MESSAGES[result.read] };
  };
}
