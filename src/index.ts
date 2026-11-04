import Resolver from '@forge/resolver';
import { JiraReleaseCollector } from './backend/collectors/jira.collector';
import { jiraReader } from './backend/collectors/jira.client';
import { createContextHandlers } from './backend/resolvers/context.resolver';

const resolver = new Resolver();
const handlers = createContextHandlers(new JiraReleaseCollector(jiraReader));
resolver.define('listReleases', handlers.listReleases);
resolver.define('getReleaseIssues', handlers.getReleaseIssues);
export const handler = resolver.getDefinitions();
