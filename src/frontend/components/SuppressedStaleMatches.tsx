import { useState } from 'react';
import type { SuppressedFinding } from '../../shared/types/risk';
import { revealFinding } from './revealFinding';

export function suppressedStaleSummary(count: number): string {
  return count === 1
    ? '1 stale requirement match was suppressed because a stronger decision-change finding applies to the same page.'
    : `${count} stale requirement matches were suppressed because stronger decision-change findings apply to the same pages.`;
}

export function suppressedStaleRationale(count: number): string {
  return count === 1
    ? 'The stale match is not deducted so the same page change is not counted twice; the decision-change deduction applies instead.'
    : 'The stale matches are not deducted so the same page changes are not counted twice; the decision-change deductions apply instead.';
}

/**
 * Discloses `stale-requirement` matches that were detected but not deducted because a
 * `decision-changed-after-work` finding already covers the same Confluence page.
 */
export function SuppressedStaleMatches({
  items,
  openEvidence,
}: {
  items: SuppressedFinding[];
  openEvidence: (url: string, label: string) => void;
}) {
  const [announcement, setAnnouncement] = useState('');
  if (items.length === 0) return null;
  return (
    <div className="scope-note" role="note" aria-label="Suppressed stale requirement matches">
      <p>
        <strong>{suppressedStaleSummary(items.length)}</strong>{' '}
        {suppressedStaleRationale(items.length)}
      </p>
      <ul>
        {items.map((item) => {
          const page = item.finding.evidence.find(
            (link) => link.source === 'confluence' && link.objectKey === item.pageId,
          );
          const label = `${item.pageTitle ?? `Confluence page ${item.pageId}`} (${item.pageId})`;
          return (
            <li key={item.finding.id}>
              {page?.url ? (
                <button className="link" onClick={() => openEvidence(page.url!, label)}>
                  {label}
                </button>
              ) : (
                label
              )}
              {page?.sourceVersion !== undefined && ` · v${page.sourceVersion}`} — Stale match:{' '}
              {item.finding.explanation} Not deducted (−{item.finding.scoreImpact} pts). Covered by{' '}
              <button
                className="link"
                onClick={() =>
                  setAnnouncement(
                    revealFinding(item.suppressedBy.id)
                      ? `Moved to finding: ${item.suppressedBy.title}.`
                      : `Finding not shown: ${item.suppressedBy.title}.`,
                  )
                }
              >
                {item.suppressedBy.title}
              </button>{' '}
              (−{item.suppressedBy.scoreImpact} pts).
            </li>
          );
        })}
      </ul>
      <p className="sr-only" role="status">
        {announcement}
      </p>
    </div>
  );
}
