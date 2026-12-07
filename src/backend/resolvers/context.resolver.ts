import type { JiraReleaseCollector } from '../collectors/jira.collector';
import { projectFromContext } from '../permissions/accessControl';
import { cursor, offset, record, selection, numericId } from '../utils/validation';
import { safely } from '../utils/errors';
import { AppError } from '../utils/errors';
import { ConfluenceCollector, unavailableConfluence } from '../collectors/confluence.collector';
import type { TeamworkGraphCollector } from '../collectors/teamworkGraph.collector';

function optionalBoolean(value: unknown): boolean | undefined {
  if (value === undefined || typeof value === 'boolean') return value;
  throw new AppError('INVALID_INPUT', 'The pagination request is invalid.');
}

export function createContextHandlers(
  collector: JiraReleaseCollector,
  confluence?: ConfluenceCollector,
  teamworkGraph?: TeamworkGraphCollector,
) {
  return {
    getConfluencePage: (request: { payload: unknown; context: unknown }) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        const pageId = numericId(input.pageId);
        const verified = await collector.reference(
          projectId,
          selection(input.release),
          numericId(input.issueId),
          pageId,
        );
        if (verified.state === 'site-unavailable' || verified.state === 'site-lookup-failed')
          return unavailableConfluence(pageId, verified.state);
        if (!confluence)
          throw new AppError('UPSTREAM_ERROR', 'Confluence collection is unavailable.');
        return confluence.collect(
          verified.reference,
          verified.origin,
          record(request.context).cloudId,
        );
      }),
    getReleaseConfluencePages: (request: { payload: unknown; context: unknown }) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        const refs = await collector.releaseReferences(projectId, selection(input.release));
        if (refs.state !== 'completed') {
          return { state: refs.state, attemptedAt: new Date().toISOString() };
        }
        if (!confluence) {
          throw new AppError('UPSTREAM_ERROR', 'Confluence collection is unavailable.');
        }
        return confluence.collectForRelease(
          refs.candidates,
          refs.origin,
          record(request.context).cloudId,
          {
            jiraHasMore: refs.jiraHasMore,
            jiraDescriptionsPartial: refs.jiraDescriptionsPartial,
          },
        );
      }),
    getReleaseDependencies: (request: { payload: unknown; context: unknown }) =>
      safely(async () => {
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        const collection = await collector.releaseIssuesForDependencies(
          projectId,
          selection(input.release),
        );
        if (!teamworkGraph) {
          throw new AppError('UPSTREAM_ERROR', 'Teamwork Graph collection is unavailable.');
        }
        return teamworkGraph.collectForRelease(
          collection.issues,
          record(request.context).cloudId,
          collection.hasMore,
        );
      }),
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
