import type { JiraReleaseCollector } from '../collectors/jira.collector';
import { projectFromContext } from '../permissions/accessControl';
import { cursor, offset, record, selection } from '../utils/validation';
import { safely } from '../utils/errors';
import { AppError } from '../utils/errors';

function optionalBoolean(value: unknown): boolean | undefined {
  if (value === undefined || typeof value === 'boolean') return value;
  throw new AppError('INVALID_INPUT', 'The pagination request is invalid.');
}

export function createContextHandlers(collector: JiraReleaseCollector) {
  return {
    listReleases: (request: { payload: unknown; context: unknown }) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload ?? {});
        return collector.list(projectId, {
          versionStartAt: offset(input.versionStartAt),
          epicNextPageToken: cursor(input.epicNextPageToken),
          versionsDone: optionalBoolean(input.versionsDone),
          epicsDone: optionalBoolean(input.epicsDone),
        });
      }),
    getReleaseIssues: (request: { payload: unknown; context: unknown }) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        return collector.issues(projectId, selection(input.release), cursor(input.nextPageToken));
      }),
  };
}
