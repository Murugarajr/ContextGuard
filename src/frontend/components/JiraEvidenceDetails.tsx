import type { ReactNode } from 'react';
import type { ContextField } from '../../shared/types/release';
import type {
  EvidenceItems,
  JiraIssueContext,
  JiraObject,
  JiraPerson,
} from '../../shared/types/jiraContext';

const personName = (value: JiraPerson) =>
  value.displayName ?? value.accountId ?? 'Name unavailable';
const reasonText = (reason: string): string => {
  switch (reason) {
    case 'malformed-item':
      return 'some returned items could not be read';
    case 'item-limit':
      return 'list inspection limit reached';
    case 'comment-coverage-unavailable':
      return 'comment coverage could not be confirmed';
    case 'comment-pages-not-collected':
      return 'some comment pages were not collected';
    case 'comment-evidence-unavailable':
      return 'some comment details are unavailable';
    case 'limited-returned-participant-evidence':
      return 'some participant evidence is unavailable';
    case 'character-limit':
      return 'text length limit reached';
    case 'element-limit':
      return 'document inspection limit reached';
    case 'depth-limit':
      return 'document nesting limit reached';
    case 'malformed-fragment':
      return 'part of the document could not be read';
    case 'unsupported-node':
      return 'some document content is unsupported';
    default:
      return 'some evidence could not be inspected';
  }
};
function person(field: ContextField<JiraPerson | null>): string {
  return field.state === 'unavailable'
    ? `Unavailable (${field.reason})`
    : field.value === null
      ? 'None explicitly returned'
      : personName(field.value);
}

function EvidenceList<T>({
  evidence,
  empty,
  render,
}: {
  evidence: EvidenceItems<T>;
  empty: string;
  render: (item: T, index: number) => ReactNode;
}) {
  if (evidence.state === 'unavailable') return <p>Unavailable ({evidence.reason})</p>;
  return (
    <>
      {evidence.state === 'partial' && (
        <p>
          Partial evidence: {evidence.reasons.map(reasonText).join('; ')}.
          {evidence.omitted > 0 && ` ${evidence.omitted} returned items were not included.`}
        </p>
      )}
      {evidence.items.length > 0 ? (
        <ul>{evidence.items.map(render)}</ul>
      ) : (
        <p>{evidence.state === 'available' ? empty : 'No usable items in inspected evidence.'}</p>
      )}
    </>
  );
}

export function JiraEvidenceDetails({
  context,
  openLink,
}: {
  context?: JiraIssueContext;
  openLink: (url: string, label: string) => void;
}) {
  if (!context) return <p>Additional Jira context unavailable.</p>;
  const issueButton = (item: JiraObject) => (
    <button
      className="link"
      onClick={() => openLink(`/browse/${encodeURIComponent(item.key)}`, item.key)}
    >
      {item.key}
    </button>
  );
  const commentEvidence = context.comments.evidence;
  return (
    <details className="jira-evidence">
      <summary>Additional Jira context</summary>
      <p className="muted">
        Returned Jira fields only. Links retain their reported meaning and direction; no dependency
        readiness is inferred. Referenced issue content was not separately collected.
      </p>
      <dl>
        <dt>Reporter</dt>
        <dd>{person(context.reporter)}</dd>
        <dt>Assignee evidence</dt>
        <dd>{person(context.assignee)}</dd>
        <dt>Last Jira update</dt>
        <dd>
          {context.recentActivity.state === 'available' ? (
            <time dateTime={context.recentActivity.value.updatedAt}>
              {new Date(context.recentActivity.value.updatedAt).toLocaleString()}
            </time>
          ) : (
            'Update time unavailable'
          )}
        </dd>
        <dt>Fix versions</dt>
        <dd>
          <EvidenceList
            evidence={context.fixVersions}
            empty="No fix versions in collected field."
            render={(version) => (
              <li key={version.id}>
                {version.name}
                {version.released === true
                  ? ' · Released'
                  : version.released === false
                    ? ' · Unreleased'
                    : ' · Release state unavailable'}
              </li>
            )}
          />
        </dd>
        <dt>Parent</dt>
        <dd>
          {context.parent.state === 'unavailable'
            ? `Unavailable (${context.parent.reason})`
            : context.parent.value === null
              ? 'No parent explicitly returned'
              : issueButton(context.parent.value)}
        </dd>
        <dt>Returned subtasks</dt>
        <dd>
          <EvidenceList
            evidence={context.children}
            empty="No subtasks in collected field."
            render={(child) => <li key={child.id}>{issueButton(child)}</li>}
          />
        </dd>
        <dt>Issue links</dt>
        <dd>
          <EvidenceList
            evidence={context.links}
            empty="No issue links in collected field."
            render={(link) => (
              <li key={`${link.id}:${link.direction}:${link.target.id}`}>
                {context.evidence.issueKey} {link.relationship} {issueButton(link.target)}
                <span className="muted">
                  {' '}
                  · Type: {link.type.name} ({link.type.id}), {link.direction} · Basis: Jira
                  issue-link field
                </span>
              </li>
            )}
          />
        </dd>
        <dt>Observed participants</dt>
        <dd>
          <EvidenceList
            evidence={context.participants}
            empty="No people in the collected participant fields."
            render={(value, index) => (
              <li key={value.accountId ?? `observation-${index}`}>{personName(value)}</li>
            )}
          />
          <p className="muted">
            Only returned assignee, reporter and collected comment authors; not every participant.
          </p>
        </dd>
      </dl>
      <details>
        <summary>Collected description text</summary>
        {context.description.state === 'unavailable' ? (
          <p>Description unavailable ({context.description.reason}).</p>
        ) : (
          <>
            {context.description.state === 'partial' && (
              <p>Partial description: {context.description.reasons.map(reasonText).join('; ')}.</p>
            )}
            <p className="evidence-text">
              {context.description.text ||
                (context.description.state === 'partial'
                  ? 'No readable text in inspected content.'
                  : 'Description explicitly empty.')}
            </p>
          </>
        )}
      </details>
      <details>
        <summary>Explicit acceptance-criteria section</summary>
        <p className="muted">
          First explicit “Acceptance criteria” heading in collected description. Custom fields and
          other sources were not inspected; this is not a missing-criteria finding.
        </p>
        {context.acceptanceCriteria.state === 'unavailable' ? (
          <p>Acceptance-criteria section unavailable ({context.acceptanceCriteria.reason}).</p>
        ) : context.acceptanceCriteria.state === 'not-found-in-description' ? (
          <p>No explicit Acceptance criteria section in this collected description.</p>
        ) : (
          <p className="evidence-text">
            {context.acceptanceCriteria.text || 'Explicit Acceptance criteria section is empty.'}
          </p>
        )}
      </details>
      <details>
        <summary>Collected comment preview</summary>
        <p className="muted">
          Only the comment page returned with the issue.{' '}
          {context.comments.total === undefined
            ? 'Visible total unavailable.'
            : `Jira reports ${context.comments.total} visible comments.`}{' '}
          {context.comments.hasMore === true
            ? 'More comment pages remain uncollected.'
            : context.comments.hasMore === false
              ? 'No later comment page reported.'
              : 'Remaining comment coverage unavailable.'}
        </p>
        <EvidenceList
          evidence={commentEvidence}
          empty="No comments in the collected page."
          render={(comment) => (
            <li key={comment.id}>
              <p>
                {person(comment.author)}
                {comment.updated
                  ? ` · Updated ${new Date(comment.updated).toLocaleString()}`
                  : ' · Update time unavailable'}
              </p>
              {comment.body.state === 'unavailable' ? (
                <p>Comment body unavailable ({comment.body.reason}).</p>
              ) : (
                <>
                  <p className="evidence-text">
                    {comment.body.text ||
                      (comment.body.state === 'partial'
                        ? 'No readable text in inspected content.'
                        : 'Comment body explicitly empty.')}
                  </p>
                  {comment.body.state === 'partial' && (
                    <p>Partial comment text: {comment.body.reasons.map(reasonText).join('; ')}.</p>
                  )}
                </>
              )}
            </li>
          )}
        />
      </details>
      <p className="muted">
        Source: {context.evidence.issueKey} · Collected{' '}
        <time dateTime={context.evidence.collectedAt}>
          {new Date(context.evidence.collectedAt).toLocaleString()}
        </time>
        . Collection time records retrieval, not Jira index freshness. Text limits: 20,000
        characters, 1,000 elements, nesting depth 24. Comment text shares a 20,000-character budget
        per issue. At most 100 items per returned list are inspected.
      </p>
    </details>
  );
}
