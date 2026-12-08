import type { RiskFinding } from '../../shared/types/risk';

/** Stable DOM id for a rendered finding, so other panels can link to it. */
export function riskFindingDomId(findingId: string): string {
  return `finding-${findingId.replace(/[^A-Za-z0-9_-]/g, '-')}`;
}

export function RiskCard({
  finding,
  openEvidence,
}: {
  finding: RiskFinding;
  openEvidence: (url: string, label: string) => void;
}) {
  return (
    <li
      className="risk-card"
      data-severity={finding.severity}
      id={riskFindingDomId(finding.id)}
      tabIndex={-1}
    >
      <div className="risk-card-header">
        <h4>{finding.title}</h4>
        <span className="risk-impact">
          {finding.scoreImpact > 0 ? `−${finding.scoreImpact} pts` : 'Advisory · 0 pts'}
        </span>
      </div>
      <p>
        <strong>Severity: {finding.severity}</strong> · Rule: {finding.ruleId}
        {finding.affectedObjects.length > 0 && ` · Affected: ${finding.affectedObjects.join(', ')}`}
      </p>
      <p>{finding.explanation}</p>
      <p>Recommended action: {finding.recommendedAction}</p>
      <p className="muted">
        {finding.evidence.map((item, index) => (
          <span key={item.id}>
            {index > 0 && ' · '}
            {item.url ? (
              <button
                className="link"
                onClick={() => openEvidence(item.url!, item.objectKey ?? item.label)}
              >
                View evidence for {item.objectKey ?? item.label}
              </button>
            ) : (
              item.label
            )}
          </span>
        ))}
        {finding.evidence.length > 0 && ' · '}
        Collected{' '}
        <time dateTime={finding.detectedAt}>{new Date(finding.detectedAt).toLocaleString()}</time>
      </p>
    </li>
  );
}
