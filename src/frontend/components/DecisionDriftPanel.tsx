import { sourceHasData } from '../../shared/context/releaseContext';
import { DECISION_DRIFT_RULE_ID } from '../../shared/drift/decisionDrift';
import type { ReleaseContext } from '../../shared/types/context';
import type { ReleaseRiskReport } from '../../shared/types/risk';
import { RiskCard } from './RiskCard';

export function DecisionDriftPanel({
  report,
  context,
  openEvidence,
}: {
  report: ReleaseRiskReport;
  context: ReleaseContext;
  openEvidence: (url: string, label: string) => void;
}) {
  const summary = report.ruleSummaries.find((item) => item.ruleId === DECISION_DRIFT_RULE_ID);
  if (!summary) return null;

  const findings = report.findings.filter((finding) => finding.type === 'decision-drift');
  const unevaluated = report.notEvaluatedItems.filter(
    (item) => item.ruleId === DECISION_DRIFT_RULE_ID,
  );
  const confluenceCollected = sourceHasData(context.sources.confluence);
  const teamworkGraphCollected = sourceHasData(context.sources.teamworkGraph);

  const missingSources: string[] = [];
  if (!confluenceCollected) {
    missingSources.push('Confluence referenced pages have not been collected');
  } else if (context.sources.confluence.state === 'partial') {
    missingSources.push('Confluence aggregation is partial');
  }
  if (!teamworkGraphCollected) {
    missingSources.push('Teamwork Graph dependencies have not been collected');
  } else if (context.sources.teamworkGraph.state === 'partial') {
    missingSources.push('Teamwork Graph dependency collection is partial');
  }

  return (
    <section className="risk-findings" aria-label="Decision drift check">
      <div className="section-heading">
        <div>
          <h3>Decision drift check</h3>
          <p className="muted">
            Decision drift: {summary.evaluatedCount} evaluated · {summary.notEvaluatedCount} not
            evaluated (deterministic rules over collected evidence)
          </p>
        </div>
      </div>

      {missingSources.length > 0 && (
        <p className="scope-note">
          Partial drift scope: {missingSources.join('; ')}. Unavailable evidence is not treated as
          absence of drift.
        </p>
      )}

      {findings.length > 0 ? (
        <ul className="finding-list">
          {findings.map((finding) => (
            <RiskCard key={finding.id} finding={finding} openEvidence={openEvidence} />
          ))}
        </ul>
      ) : !confluenceCollected && !teamworkGraphCollected ? (
        <p>
          Referenced Confluence pages and Teamwork Graph dependencies have not been collected yet;
          cross-source decision drift cannot be evaluated.
        </p>
      ) : summary.evaluatedCount > 0 && summary.notEvaluatedCount === 0 && confluenceCollected ? (
        <p>No deterministic decision or commitment drift detected in collected evidence.</p>
      ) : summary.evaluatedCount > 0 ? (
        <p>
          No deterministic decision drift detected in evaluated items; uncollected or partial items
          remain unverified.
        </p>
      ) : !confluenceCollected ? (
        <p>
          Confluence pages have not been collected yet; Confluence decision drift cannot be
          evaluated.
        </p>
      ) : (
        <p>No Confluence decision pages or dependency contradictions could be evaluated.</p>
      )}

      {unevaluated.length > 0 && (
        <details className="unevaluated-issues">
          <summary>
            Decision drift not evaluated: {unevaluated.length}{' '}
            {unevaluated.length === 1 ? 'item' : 'items'} — not collected or evidence unavailable
          </summary>
          <ul>
            {unevaluated.map((item, index) => (
              <li key={`${item.scope}:${index}`}>
                {item.scope}: {item.reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
