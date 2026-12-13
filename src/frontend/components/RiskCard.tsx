import { groupImpact, groupRepeated } from '../../shared/risk/groupFindings';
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

/** Renders findings as cards, combining the ones that say the same thing about different issues. */
export function RiskCards({
  findings,
  openEvidence,
}: {
  findings: readonly RiskFinding[];
  openEvidence: (url: string, label: string) => void;
}) {
  return (
    <ul className="finding-list">
      {groupRepeated(findings).map((group) => {
        const first = group.items[0]!;
        if (group.items.length === 1)
          return <RiskCard key={first.id} finding={first} openEvidence={openEvidence} />;
        const impact = groupImpact(group);
        return (
          <li key={first.id} className="risk-card" data-severity={first.severity}>
            <div className="risk-card-header">
              <h4>{group.title}</h4>
              <span className="risk-impact">
                {impact > 0 ? `−${impact} pts` : 'Advisory · 0 pts'}
              </span>
            </div>
            <p>
              <strong>Severity: {first.severity}</strong> · Rule: {first.ruleId} · −
              {first.scoreImpact} pts for each issue
            </p>
            <p>Recommended action: {group.recommendedAction}</p>
            <details className="unevaluated-issues">
              <summary>Show the {group.items.length} issues</summary>
              <ul>
                {group.items.map((finding) => (
                  <li key={finding.id}>
                    {finding.explanation}{' '}
                    {finding.evidence.map((item) =>
                      item.url ? (
                        <button
                          key={item.id}
                          className="link"
                          onClick={() => openEvidence(item.url!, item.objectKey ?? item.label)}
                        >
                          View evidence for {item.objectKey ?? item.label}
                        </button>
                      ) : null,
                    )}
                    <span className="muted">
                      {' · '}Collected{' '}
                      <time dateTime={finding.detectedAt}>
                        {new Date(finding.detectedAt).toLocaleString()}
                      </time>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
