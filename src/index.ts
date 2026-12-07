import Resolver from '@forge/resolver';
import { JiraReleaseCollector } from './backend/collectors/jira.collector';
import { jiraReader } from './backend/collectors/jira.client';
import { createContextHandlers } from './backend/resolvers/context.resolver';
import { ConfluenceCollector } from './backend/collectors/confluence.collector';
import { confluenceReader, confluenceConnection } from './backend/collectors/confluence.client';
import { TeamworkGraphCollector } from './backend/collectors/teamworkGraph.collector';
import { teamworkGraphReader } from './backend/collectors/teamworkGraph.client';
import { createSnapshotHandlers } from './backend/resolvers/snapshot.resolver';
import { ReleaseSnapshotService } from './backend/storage/snapshotService';
import { kvsSnapshotStore } from './backend/storage/kvsSnapshotStore';

const resolver = new Resolver();
const collector = new JiraReleaseCollector(jiraReader);
const handlers = createContextHandlers(
  collector,
  new ConfluenceCollector(confluenceReader, confluenceConnection),
  new TeamworkGraphCollector(teamworkGraphReader),
);
const snapshots = createSnapshotHandlers(new ReleaseSnapshotService(collector, kvsSnapshotStore));
resolver.define('listReleases', handlers.listReleases);
resolver.define('getReleaseIssues', handlers.getReleaseIssues);
resolver.define('getConfluencePage', handlers.getConfluencePage);
resolver.define('getReleaseConfluencePages', handlers.getReleaseConfluencePages);
resolver.define('getReleaseDependencies', handlers.getReleaseDependencies);
resolver.define('saveSnapshot', snapshots.saveSnapshot);
resolver.define('listSnapshots', snapshots.listSnapshots);
resolver.define('getSnapshot', snapshots.getSnapshot);
resolver.define('compareSnapshot', snapshots.compareSnapshot);
resolver.define('compareSnapshots', snapshots.compareSnapshots);
resolver.define('deleteSnapshot', snapshots.deleteSnapshot);
export const handler = resolver.getDefinitions();
