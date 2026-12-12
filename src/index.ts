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
import { createSemanticClaimHandlers } from './backend/resolvers/semanticClaims.resolver';
import { createForgeLlmClaimModel } from './backend/ai/forgeLlmClaimModel';
import { createReleaseReport } from './backend/rovo/releaseReport';
import { demoClient } from './backend/demo/demo.client';
import { DemoDataService } from './backend/demo/demoData';
import { createDemoHandlers } from './backend/resolvers/demo.resolver';

const resolver = new Resolver();
const collector = new JiraReleaseCollector(jiraReader);
const confluence = new ConfluenceCollector(confluenceReader, confluenceConnection);
const teamworkGraph = new TeamworkGraphCollector(teamworkGraphReader);
const handlers = createContextHandlers(collector, confluence, teamworkGraph);
// Increment 2 (D1/D9): Forge LLMs, claude-haiku-5-5. D8: enabled only in the DEVELOPMENT
// environment, on synthetic data, until data handling is confirmed in writing; elsewhere it
// reports "not configured" and reads or sends nothing.
const claims = createSemanticClaimHandlers(collector, confluence, createForgeLlmClaimModel());
const snapshots = createSnapshotHandlers(new ReleaseSnapshotService(collector, kvsSnapshotStore));
// The only code that writes to Jira or Confluence: labelled demo data, after the user confirms.
const demo = createDemoHandlers(new DemoDataService(jiraReader, demoClient, confluenceConnection));
resolver.define('checkDemoData', demo.checkDemoData);
resolver.define('createDemoData', demo.createDemoData);
resolver.define('listReleases', handlers.listReleases);
resolver.define('getReleaseIssues', handlers.getReleaseIssues);
resolver.define('getConfluencePage', handlers.getConfluencePage);
resolver.define('getReleaseConfluencePages', handlers.getReleaseConfluencePages);
resolver.define('getReleaseDependencies', handlers.getReleaseDependencies);
resolver.define('getClaimAnalysisStatus', claims.getClaimAnalysisStatus);
resolver.define('analyzeDecisionClaims', claims.analyzeDecisionClaims);
resolver.define('saveSnapshot', snapshots.saveSnapshot);
resolver.define('listSnapshots', snapshots.listSnapshots);
resolver.define('getSnapshot', snapshots.getSnapshot);
resolver.define('compareSnapshot', snapshots.compareSnapshot);
resolver.define('compareSnapshots', snapshots.compareSnapshots);
resolver.define('deleteSnapshot', snapshots.deleteSnapshot);
export const handler = resolver.getDefinitions();
// Rovo agent action: read-only, as the invoking user, with the panel's own rules and score.
export const rovoReleaseReport = createReleaseReport({
  jira: jiraReader,
  collector,
  confluence,
  teamworkGraph,
});
