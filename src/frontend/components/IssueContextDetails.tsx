import type { ReleaseIssue } from '../../shared/types/release';

export function IssueContextDetails({
  issue,
  openEvidence,
}: {
  issue: ReleaseIssue;
  openEvidence: () => void;
}) {
  return (
    <details className="issue-context">
      <summary>Context details for {issue.key}</summary>
      <dl>
        <dt>Labels</dt>
        <dd>
          {issue.labels.state === 'unavailable'
            ? 'Labels unavailable'
            : issue.labels.value.length === 0
              ? 'No labels'
              : issue.labels.value.join(', ')}
        </dd>
        <dt>Resolution</dt>
        <dd>
          {issue.resolution.state === 'unavailable'
            ? 'Resolution unavailable'
            : issue.resolution.value === null
              ? 'Unresolved'
              : issue.resolution.value.name}
        </dd>
        <dt>Evidence</dt>
        <dd>
          <button className="link" onClick={openEvidence}>
            Open Jira evidence for {issue.evidence.objectKey}
          </button>
        </dd>
        <dt>Collected</dt>
        <dd>
          <time dateTime={issue.collectedAt}>{new Date(issue.collectedAt).toLocaleString()}</time>
        </dd>
      </dl>
    </details>
  );
}
