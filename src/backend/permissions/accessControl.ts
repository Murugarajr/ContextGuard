import type { JiraReader } from '../collectors/jira.types';
import { AppError } from '../utils/errors';
import { numericId, record } from '../utils/validation';

export function projectFromContext(value: unknown): string {
  const context = record(value);
  if (typeof context.accountId !== 'string' || !context.accountId) {
    throw new AppError('PERMISSION_DENIED', 'Sign in to Jira to view release context.');
  }
  // Resolve the project from Forge's backend context, never from the frontend payload.
  const extension = record(context.extension);
  const project = record(extension.project);
  return numericId(project.id);
}

export async function assertProjectAccess(jira: JiraReader, projectId: string) {
  const permissions = await jira.permissions(projectId);
  if (!permissions.permissions.BROWSE_PROJECTS?.havePermission) {
    throw new AppError(
      'PERMISSION_DENIED',
      'You need Browse Projects permission to view this release.',
    );
  }
  const project = await jira.project(projectId);
  if (project.id !== projectId) {
    throw new AppError('PERMISSION_DENIED', 'The project could not be verified.');
  }
  return project;
}

/** Closed reason codes for a rejected site identity; they never carry any part of the URL. */
export type SiteOriginRejection =
  | 'not-object'
  | 'missing'
  | 'not-string'
  | 'too-long'
  | 'unparsable'
  | 'not-https'
  | 'credentials'
  | 'path'
  | 'query'
  | 'fragment'
  | 'port';

export type SiteOriginCheck =
  { ok: true; origin: string } | { ok: false; reason: SiteOriginRejection };

const rejected = (reason: SiteOriginRejection): SiteOriginCheck => ({ ok: false, reason });

/** Validate Jira instance metadata into a trusted HTTPS site origin; never salvage a partial URL.
 * The first failing rule is reported, in a fixed order. */
export function trustedSiteOrigin(value: unknown): SiteOriginCheck {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    return rejected('not-object');
  const { baseUrl } = value as { baseUrl?: unknown };
  if (baseUrl === undefined || baseUrl === '') return rejected('missing');
  if (typeof baseUrl !== 'string') return rejected('not-string');
  if (baseUrl.length > 2048) return rejected('too-long');
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return rejected('unparsable');
  }
  if (url.protocol !== 'https:') return rejected('not-https');
  if (url.username || url.password) return rejected('credentials');
  if (url.pathname !== '/') return rejected('path');
  if (url.search) return rejected('query');
  if (url.hash) return rejected('fragment');
  if (url.port !== '') return rejected('port');
  return { ok: true, origin: url.origin };
}
