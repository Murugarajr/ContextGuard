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

/** Validate Jira instance metadata into a trusted HTTPS site origin; never salvage a partial URL. */
export function trustedSiteOrigin(value: unknown): string | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const { baseUrl } = value as { baseUrl?: unknown };
  if (typeof baseUrl !== 'string' || baseUrl.length === 0 || baseUrl.length > 2048)
    return undefined;
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    return undefined;
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/' ||
    url.port !== ''
  )
    return undefined;
  return url.origin;
}
