import { useState } from 'react';
import type { AggregatedConfluencePageState } from '../../shared/types/confluence';
import type { ReleaseContext, SourceResult } from '../../shared/types/context';
import { sourceHasData } from '../../shared/context/releaseContext';

type UncollectedConfluencePage = Exclude<AggregatedConfluencePageState, { state: 'collected' }>;

const isAttemptedFailure = (
  item: AggregatedConfluencePageState,
): item is Extract<UncollectedConfluencePage, { state: 'unavailable' | 'denied' | 'failed' }> =>
  item.state === 'unavailable' || item.state === 'denied' || item.state === 'failed';

const isCappedPage = (
  item: AggregatedConfluencePageState,
): item is Extract<UncollectedConfluencePage, { state: 'not-collected' }> =>
  item.state === 'not-collected' && item.reason === 'limit-reached';

const isNotRequestedPage = (
  item: AggregatedConfluencePageState,
): item is Extract<UncollectedConfluencePage, { state: 'not-collected' }> =>
  item.state === 'not-collected' && item.reason !== 'limit-reached';

function UncollectedPageGroup({
  title,
  entries,
}: {
  title: string;
  entries: readonly UncollectedConfluencePage[];
}) {
  if (entries.length === 0) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul>
        {entries.map((entry) => (
          <li key={`${entry.pageId}:${entry.state}:${entry.reason}`}>
            Page {entry.pageId}: {pageStateLabel(entry.state, entry.reason)}
            {entry.referencedBy.length > 0 &&
              ` · Referenced by ${entry.referencedBy.map((r) => r.issueKey).join(', ')}`}
          </li>
        ))}
      </ul>
    </>
  );
}

function pageStateLabel(state: string, reason: string): string {
  if (state === 'not-collected' && reason === 'limit-reached') {
    return 'Not collected (per-release page cap reached)';
  }
  if (state === 'not-collected') return `Not collected (${reason})`;
  if (state === 'denied') return `Access denied (${reason})`;
  if (state === 'failed') return `Retrieval failed (${reason})`;
  return `Unavailable (${reason})`;
}

function SourceState<T>({
  source,
  notRequestedText = 'Not requested in this grouped view; selected page evidence is shown within issue description references',
}: {
  source: SourceResult<T>;
  notRequestedText?: string;
}) {
  if (source.state === 'unavailable') {
    const reasons = {
      'not-connected': 'Not connected',
      'not-configured': 'Not configured',
      'access-not-approved': 'App access has not been approved',
      'not-requested': notRequestedText,
    };
    return <p>{reasons[source.reason]}. Context unavailable.</p>;
  }
  if (!sourceHasData(source))
    return (
      <p>
        {source.state === 'denied' ? 'Access denied' : 'Collection failed'}. Context unavailable; no
        successful collection time is reported.
      </p>
    );
  return (
    <p>
      {source.state === 'partial' ? 'Partial collection' : 'Collected visible context'} · Collected{' '}
      <time dateTime={source.collectedAt}>{new Date(source.collectedAt).toLocaleString()}</time>
      {source.coverage.hasMore ? ' · More results remain.' : ''}
    </p>
  );
}

function dependencyFailureLabel(reason?: string): string {
  switch (reason) {
    case 'omitted-or-inaccessible':
      return 'Omitted by Teamwork Graph or inaccessible to current user';
    case 'access-denied':
    case 'denied':
      return 'Teamwork Graph access denied';
    case 'authentication-required':
      return 'Teamwork Graph user authentication required';
    case 'rate-limited':
      return 'Rate-limited before completion';
    case 'graphql-error':
      return 'Teamwork Graph GraphQL query error';
    case 'invalid-target':
      return 'Invalid or unresolvable target issue identifier';
    case 'limit-reached':
      return 'Not collected due to cap';
    case 'source-query-failed':
      return 'Not collected because source release issue query failed';
    default:
      return 'Collection failed or unavailable';
  }
}

export function ContextMap({
  context,
  openLink,
}: {
  context: ReleaseContext;
  openLink: (url: string, label: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const confluenceStates = sourceHasData(context.sources.confluence)
    ? (context.sources.confluence.data.pageStates ?? [])
    : [];
  const attemptedFailedPages = confluenceStates.filter(isAttemptedFailure);
  const cappedPages = confluenceStates.filter(isCappedPage);
  const notRequestedPages = confluenceStates.filter(isNotRequestedPage);
  const dependencyStates = sourceHasData(context.sources.teamworkGraph)
    ? (context.sources.teamworkGraph.data.dependencyStates ?? [])
    : [];
  const sourceFailures = sourceHasData(context.sources.teamworkGraph)
    ? (context.sources.teamworkGraph.data.sourceFailures ?? [])
    : [];
  const collectedDependencies = dependencyStates.filter((entry) => entry.state === 'collected');
  const unavailableDependencies = dependencyStates.filter(
    (entry) =>
      entry.state === 'unavailable' || entry.state === 'denied' || entry.state === 'failed',
  );
  const cappedDependencies = dependencyStates.filter(
    (entry) => entry.state === 'not-collected' && entry.reason === 'limit-reached',
  );
  const notRequestedDependencies = dependencyStates.filter(
    (entry) => entry.state === 'not-collected' && entry.reason !== 'limit-reached',
  );
  return (
    <details className="context-map" onToggle={(event) => setExpanded(event.currentTarget.open)}>
      <summary>Release context map</summary>
      {expanded && (
        <>
          <p className="scope-note">
            Grouped collected evidence, not a release-readiness assessment. Counts cover retrieved
            visible issues only. Unavailable sources cannot establish absence of decisions, pull
            requests or dependencies. Collection times do not guarantee source index freshness.
          </p>
          <section aria-label="Jira context group">
            <h3>Jira issues and relationships</h3>
            <SourceState source={context.sources.jira} />
            <ul>
              {context.issues.map((issue) => (
                <li key={issue.id}>
                  <button className="link" onClick={() => openLink(issue.evidence.url, issue.key)}>
                    Open {issue.key} from context map
                  </button>{' '}
                  · {issue.summary}
                </li>
              ))}
            </ul>
            {context.issues.length === 0 && <p>No issues on the retrieved visible pages.</p>}
            <h4>Returned issue links</h4>
            <ul>
              {context.relationships
                .filter((relationship) => relationship.basis === 'jira-issue-link')
                .map((relationship) => (
                  <li key={relationship.id}>
                    {context.issues.find((issue) => issue.id === relationship.sourceId)?.key ??
                      'Collected source issue'}{' '}
                    {relationship.label} {relationship.targetKey ?? relationship.targetId} ·{' '}
                    {relationship.direction} · Jira link type {relationship.sourceTypeId}
                  </li>
                ))}
            </ul>
            <p className="muted">
              Links preserve Jira's returned type/direction. Link targets were not separately
              collected. No blocker or dependency classification is inferred. Missing or partial
              link fields are disclosed within each issue's additional context.
            </p>
            <h4>Observed people</h4>
            <ul>
              {context.people.map((person) => (
                <li key={person.id}>
                  {person.displayName.state === 'available'
                    ? person.displayName.value
                    : 'Name unavailable'}
                  {person.accountId ? '' : ' · Account identity unavailable'}
                </li>
              ))}
            </ul>
            <p className="muted">
              Only people observed in collected fields; this is not an owner-completeness or
              activity check.
            </p>
          </section>
          <section aria-label="Confluence context group">
            <h3>Confluence pages, decisions and requirements</h3>
            <SourceState source={context.sources.confluence} />
            {sourceHasData(context.sources.confluence) && (
              <>
                {context.pages.length > 0 && (
                  <>
                    <h4>Collected pages</h4>
                    <ul>
                      {context.pages.map((page) => {
                        const stateEntry = confluenceStates.find(
                          (item) => item.state === 'collected' && item.pageId === page.id,
                        );
                        const url = page.evidence[0]?.url;
                        const refKeys =
                          stateEntry?.referencedBy.map((item) => item.issueKey).join(', ') ?? '';
                        return (
                          <li key={page.id}>
                            {url ? (
                              <button className="link" onClick={() => openLink(url, page.title)}>
                                {page.title}
                              </button>
                            ) : (
                              page.title
                            )}{' '}
                            · Version {page.version > 0 ? page.version : 'unavailable'} ·{' '}
                            {page.modifiedAt.state === 'available'
                              ? `Modified ${new Date(page.modifiedAt.value).toLocaleString()} · `
                              : 'Modified time unavailable · '}
                            {page.classification === 'unverified'
                              ? 'Classification unverified'
                              : page.classification === 'explicit-decision'
                                ? 'Explicit decision evidence'
                                : 'Explicit requirement evidence'}
                            {refKeys && ` · Referenced by ${refKeys}`}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
                <UncollectedPageGroup
                  title="Attempted but unavailable or failed"
                  entries={attemptedFailedPages}
                />
                <UncollectedPageGroup title="Not collected due to cap" entries={cappedPages} />
                <UncollectedPageGroup title="Pages not requested" entries={notRequestedPages} />
                {context.pages.length === 0 &&
                  attemptedFailedPages.length === 0 &&
                  cappedPages.length === 0 &&
                  notRequestedPages.length === 0 && (
                    <p>No pages in this collected source result.</p>
                  )}
              </>
            )}
            <p className="muted">
              A hyperlink in a Jira description alone does not collect or classify its target, prove
              approval, or establish a dependency.
            </p>
          </section>
          <section aria-label="Bitbucket context group">
            <h3>Bitbucket pull requests</h3>
            <SourceState source={context.sources.bitbucket} />
            {sourceHasData(context.sources.bitbucket) && (
              <>
                {context.pullRequests.length > 0 ? (
                  <ul>
                    {context.pullRequests.map((pr) => (
                      <li key={`${pr.repository}:${pr.id}`}>
                        {pr.repository} #{pr.id}: {pr.title} · {pr.state}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No pull requests in this collected source result.</p>
                )}
              </>
            )}
          </section>
          <section aria-label="Graph context group">
            <h3>Teams and dependencies</h3>
            <SourceState
              source={context.sources.teamworkGraph}
              notRequestedText="Not requested in this grouped view; use Collect dependency readiness to query cross-release blocked-by dependencies"
            />
            {sourceHasData(context.sources.teamworkGraph) && (
              <>
                {context.teams.length > 0 && (
                  <ul>
                    {context.teams.map((team) => (
                      <li key={team.id}>{team.name}</li>
                    ))}
                  </ul>
                )}
                {collectedDependencies.length > 0 ? (
                  <ul>
                    {collectedDependencies.map((entry) => {
                      const label = entry.targetKey;
                      const readiness =
                        entry.readiness === 'ready'
                          ? 'Done'
                          : entry.readiness === 'not-ready'
                            ? 'Not done'
                            : 'Readiness unavailable';
                      const blockedList = entry.referencedBy.map((ref) => ref.issueKey).join(', ');
                      return (
                        <li key={entry.targetAri}>
                          {entry.webUrl ? (
                            <button className="link" onClick={() => openLink(entry.webUrl, label)}>
                              Open {label} from context map
                            </button>
                          ) : (
                            label
                          )}
                          {entry.summary ? ` · ${entry.summary}` : ''} · {readiness}
                          {entry.statusName ? ` (${entry.statusName})` : ''}
                          {entry.readFrom === 'jira-issue-link' ? ' · Read from Jira' : ''}
                          {blockedList ? ` · Blocks ${blockedList}` : ''}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  dependencyStates.length === 0 &&
                  context.dependencies.length > 0 && (
                    <ul>
                      {context.dependencies.map((dependency) => (
                        <li key={dependency.id}>{dependency.title}</li>
                      ))}
                    </ul>
                  )
                )}
                {sourceFailures.length > 0 && (
                  <>
                    <h4>Attempted source issue queries unavailable or failed</h4>
                    <ul>
                      {sourceFailures.map((failure) => (
                        <li key={`srcfail:${failure.issueId}`}>
                          {failure.issueKey} · {dependencyFailureLabel(failure.reason)} (
                          {failure.reason})
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {unavailableDependencies.length > 0 && (
                  <>
                    <h4>Attempted dependencies unavailable, omitted, or failed</h4>
                    <ul>
                      {unavailableDependencies.map((entry, index) =>
                        entry.state === 'collected' ? null : (
                          <li key={`${entry.targetIssueId}:${index}`}>
                            {entry.targetKey ?? `Issue ${entry.targetIssueId}`}
                            {' · '}
                            {dependencyFailureLabel(entry.reason)}
                            {entry.referencedBy.length > 0
                              ? ` · Blocks ${entry.referencedBy.map((ref) => ref.issueKey).join(', ')}`
                              : ''}
                          </li>
                        ),
                      )}
                    </ul>
                  </>
                )}
                {cappedDependencies.length > 0 && (
                  <>
                    <h4>Dependencies not collected due to cap</h4>
                    <ul>
                      {cappedDependencies.map((entry, index) =>
                        entry.state !== 'not-collected' ? null : (
                          <li key={`cap:${entry.targetIssueId}:${index}`}>
                            {entry.targetKey ?? `Issue ${entry.targetIssueId}`} ·{' '}
                            {dependencyFailureLabel(entry.reason)}
                          </li>
                        ),
                      )}
                    </ul>
                  </>
                )}
                {notRequestedDependencies.length > 0 && (
                  <>
                    <h4>Dependencies not requested</h4>
                    <ul>
                      {notRequestedDependencies.map((entry, index) =>
                        entry.state !== 'not-collected' ? null : (
                          <li key={`notreq:${entry.targetIssueId}:${index}`}>
                            {entry.targetKey ?? `Issue ${entry.targetIssueId}`} ·{' '}
                            {dependencyFailureLabel(entry.reason)}
                          </li>
                        ),
                      )}
                    </ul>
                  </>
                )}
                {context.sources.teamworkGraph.data.jiraHasMore && (
                  <p className="muted">
                    Additional Jira release issues beyond the bounded scan cap were not inspected
                    for dependencies.
                  </p>
                )}
                {context.teams.length === 0 &&
                  context.dependencies.length === 0 &&
                  dependencyStates.length === 0 &&
                  sourceFailures.length === 0 && (
                    <p>No teams or dependencies in this collected source result.</p>
                  )}
              </>
            )}
          </section>
        </>
      )}
    </details>
  );
}
