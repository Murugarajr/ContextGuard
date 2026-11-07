import Resolver from '@forge/resolver';
import { JiraReleaseCollector } from './backend/collectors/jira.collector';
import { jiraReader } from './backend/collectors/jira.client';
import { createContextHandlers } from './backend/resolvers/context.resolver';
import { ConfluenceCollector } from './backend/collectors/confluence.collector';
import { confluenceReader, confluenceConnection } from './backend/collectors/confluence.client';

const resolver = new Resolver();
const handlers = createContextHandlers(
  new JiraReleaseCollector(jiraReader),
  new ConfluenceCollector(confluenceReader, confluenceConnection),
);
resolver.define('listReleases', handlers.listReleases);
resolver.define('getReleaseIssues', handlers.getReleaseIssues);
resolver.define('getConfluencePage', handlers.getConfluencePage);
export const handler = resolver.getDefinitions();
