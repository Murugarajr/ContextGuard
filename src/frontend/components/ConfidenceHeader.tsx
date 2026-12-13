import { groupRepeated } from '../../shared/risk/groupFindings';
import type { ReleaseRiskReport } from '../../shared/types/risk';

/** Builds a partial-assessment summary matching whichever source or item gaps are present. */
function partialAssessmentMessage(report: ReleaseRiskReport): string {
  const hasUnavailable = report.unavailableSources.length > 0;
  const hasNotEvaluated = report.notEvaluatedItems.length > 0;
  if (hasUnavailable && hasNotEvaluated) {
    return 'Partial assessment: derived only from the collected context. Some sources remain unavailable and some items could not be evaluated.';
  }
  if (hasUnavailable) {
    return 'Partial assessment: derived only from the collected context. Some sources remain unavailable.';
  }
  if (hasNotEvaluated) {
    return 'Partial assessment: derived only from the collected context. Some items could not be evaluated.';
  }
  return 'Partial assessment: derived only from the collected context. Unavailable sources or not-evaluated items limit this figure.';
}

export function ConfidenceHeader({ report }: { report: ReleaseRiskReport }) {
  return (
    <section className="confidence-header" aria-label="Release confidence">
      <div className="confidence-summary">
        <div>
          <p className="eyebrow">Deterministic risk assessment</p>
          <h3>
            Release confidence: {report.confidenceScore} / {report.baseScore}
          </h3>
          <p className="muted">
            Base {report.baseScore} − {report.totalDeductions} total deductions ={' '}
            {report.confidenceScore}
            {report.clamped ? ' (clamped to 0–100)' : ''}
            {report.assessedAt ? (
              <>
                {' · '}Evaluated from data collected{' '}
                <time dateTime={report.assessedAt}>
                  {new Date(report.assessedAt).toLocaleString()}
                </time>
              </>
            ) : null}
          </p>
        </div>
        {report.isPartialAssessment && (
          <p className="scope-note">{partialAssessmentMessage(report)}</p>
        )}
      </div>

      <div className="confidence-grid">
        <div className="confidence-block" aria-label="Itemised deductions">
          <h4>Itemised deductions</h4>
          {report.deductions.length > 0 ? (
            <ul className="deduction-list">
              {groupRepeated(report.deductions).map((group) => (
                <li key={group.items[0]!.findingId}>
                  <span>
                    {group.title} ({group.items[0]!.severity})
                  </span>
                  <strong>−{group.items.reduce((sum, item) => sum + item.amount, 0)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">No deductions from evaluated risk rules.</p>
          )}
        </div>

        <div className="confidence-block" aria-label="Unavailable evidence">
          <h4>Unavailable evidence</h4>
          {report.unavailableSources.length > 0 ? (
            <ul className="unavailable-list">
              {report.unavailableSources.map((source) => (
                <li key={`${source.source}:${source.state}`}>
                  <strong>{source.label}</strong> ({source.state}): {source.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">All configured context sources were available.</p>
          )}
        </div>
      </div>

      <div className="confidence-block" aria-label="Not-evaluated items">
        <h4>Not-evaluated items</h4>
        {report.notEvaluatedItems.length > 0 ? (
          <details className="unevaluated-issues">
            <summary>
              {report.notEvaluatedItems.length}{' '}
              {report.notEvaluatedItems.length === 1 ? 'item' : 'items'} could not be evaluated due
              to missing, partial, or external evidence
            </summary>
            <ul>
              {report.notEvaluatedItems.map((item, index) => (
                <li key={`${item.ruleId}:${item.scope}:${index}`}>
                  <strong>{item.scope}</strong> ({item.ruleId}): {item.reason}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p className="muted">
            All active risk rules had complete evidence for the collected context.
          </p>
        )}
      </div>
    </section>
  );
}
