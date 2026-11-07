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
