import { evaluateOpenBlockers } from '../../shared/risk/openBlockers';
import type { ReleaseIssuesPage } from '../../shared/types/release';

export function BlockerFindings({
  context,
  openEvidence,
}: {
  context: ReleaseIssuesPage;
  openEvidence: (url: string, key: string) => void;
}) {
  // Derive from the current merged context, so refresh/selection cannot retain old findings.
  const report = evaluateOpenBlockers(context.issues);
  const unevaluated = report.evaluations.filter((result) => result.outcome === 'not-evaluated');
  return (
    <section className="blocker-findings" aria-label="Release blocker check">
      <h3>Release blocker check</h3>
      <p className="muted">
        {report.evaluatedCount} evaluated · {report.notEvaluatedCount} not evaluated ·{' '}
        {report.evaluations.length} retrieved visible issues
      </p>
      <p className="muted">
        Checks only the exact release-blocker label and Jira resolution in retrieved issues. Other
        risks and release readiness are outside this check.
        {context.coverage.hasMore && ' More pages remain; results are partial.'}
        {!context.coverage.startedFromFirstPage &&
          ' Retrieval did not start at the first page.'}{' '}
        Inaccessible issues are outside this check.
      </p>
      {report.findings.length > 0 ? (
        <ul className="finding-list">
          {report.findings.map((finding) => (
            <li key={finding.id}>
              <h4>{finding.title}</h4>
              <p>
                <strong>Severity: {finding.severity}</strong>
              </p>
              <p>{finding.explanation}</p>
              <p>Recommended action: {finding.recommendedAction}</p>
              <p className="muted">
                <button
                  className="link"
                  onClick={() => openEvidence(finding.evidence.url, finding.issueKey)}
                >
                  View blocker evidence for {finding.issueKey}
                </button>
                {' · '}Collected{' '}
                <time dateTime={finding.collectedAt}>
                  {new Date(finding.collectedAt).toLocaleString()}
                </time>
              </p>
            </li>
          ))}
        </ul>
      ) : report.evaluatedCount > 0 ? (
        <p>No matching blockers in evaluated issues</p>
      ) : (
        <p>
          {report.notEvaluatedCount > 0
            ? 'Blocker check not evaluated'
            : 'No retrieved issues to evaluate'}
        </p>
      )}
      {unevaluated.length > 0 && (
        <details className="unevaluated-issues">
          <summary>
            Not evaluated: {unevaluated.length} {unevaluated.length === 1 ? 'issue' : 'issues'} —
            evidence unavailable
          </summary>
          <ul>
            {unevaluated.map((result, index) => (
              <li key={`${result.issueId}:${index}`}>
                {result.issueKey || 'Issue key unavailable'}: {result.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
