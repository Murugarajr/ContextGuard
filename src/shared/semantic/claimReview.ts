import type { DriftEvaluation } from '../types/drift';
import {
  CLAIM_HIGH_CONFIDENCE,
  CLAIM_REVIEW_THRESHOLD,
  type ClaimConfidenceLabel,
  type ClaimExtractionInput,
  type ClaimReviewTier,
  type ClaimTierReason,
  type SemanticClaim,
} from '../types/semanticClaims';
import { normalizeForQuote, type ValidatedClaim } from './claimSchema';

/** Segment kinds that count as structured page evidence for a claim's source. */
const STRUCTURED_SOURCE = new Set(['title', 'property', 'status', 'heading']);
/** Deterministic drift rules whose match on the same page corroborates a decision claim. */
const CORROBORATING_RULES = new Set(['decision-superseded', 'decision-changed-after-work']);

export function confidenceLabel(confidence: number): ClaimConfidenceLabel {
  if (confidence < CLAIM_REVIEW_THRESHOLD) return 'low';
  return confidence < CLAIM_HIGH_CONFIDENCE ? 'medium' : 'high';
}

const comparable = (value: string) => normalizeForQuote(value).toLowerCase();

/**
 * Assign a review tier from deterministic facts only. The model's confidence can lower a tier
 * but never raise one on its own:
 * - `needs-review`: confidence below the threshold, truncated input, prose-only source, or any
 *   `contradicts` relation.
 * - `advisory`: otherwise (confident, structured source, complete input, no conflict).
 * - `corroborated`: advisory and a different Page Properties row or status macro on the same page
 *   contains the claim's object.
 * Every tier is unscored.
 */
export function tierClaim(claim: ValidatedClaim, input: ClaimExtractionInput): SemanticClaim {
  const segments = new Map(input.segments.map((segment) => [segment.id, segment]));
  const source = segments.get(claim.sourceLocation)!;
  const needsReview: ClaimTierReason[] = [];
  if (claim.confidence < CLAIM_REVIEW_THRESHOLD) needsReview.push('low-confidence');
  if (input.disclosure.truncated) needsReview.push('input-truncated');
  if (!STRUCTURED_SOURCE.has(source.kind)) needsReview.push('prose-only');
  if (claim.relations.some((relation) => relation.relation === 'contradicts'))
    needsReview.push('possible-conflict');

  let tier: ClaimReviewTier;
  let reasons: ClaimTierReason[];
  if (needsReview.length > 0) {
    tier = 'needs-review';
    reasons = needsReview;
  } else {
    reasons = ['structured-source'];
    const object = comparable(claim.object);
    const corroborated =
      object.length >= 3 &&
      input.segments.some(
        (segment) =>
          segment.id !== source.id &&
          (segment.kind === 'property' || segment.kind === 'status') &&
          comparable(segment.text).includes(object),
      );
    tier = corroborated ? 'corroborated' : 'advisory';
    if (corroborated) reasons.push('corroborated-by-page-metadata');
  }

  return {
    id: claim.id,
    pageId: input.pageId,
    pageVersion: input.pageVersion,
    subject: claim.subject,
    predicate: claim.predicate,
    object: claim.object,
    constraint: claim.constraint,
    kind: claim.kind,
    sourceLocation: source.id,
    sourceLabel: source.label,
    evidenceExcerpt: claim.evidenceExcerpt,
    confidence: claim.confidence,
    confidenceLabel: confidenceLabel(claim.confidence),
    relations: claim.relations.map((relation) => ({
      ...relation,
      issueUrl: `/browse/${encodeURIComponent(relation.issueKey)}`,
      issueLocationLabel: segments.get(relation.issueLocation)?.label ?? relation.issueLocation,
    })),
    tier,
    tierReasons: reasons,
    scoreImpact: 0,
  };
}

/**
 * Promote `advisory` decision claims to `corroborated` when a deterministic drift rule matched on
 * the same page. Never demotes, never touches `needs-review`, and never produces findings.
 */
export function applyDriftCorroboration(
  claims: readonly SemanticClaim[],
  evaluations: readonly DriftEvaluation[],
): SemanticClaim[] {
  const matchedPages = new Set(
    evaluations
      .filter((item) => item.outcome === 'match' && CORROBORATING_RULES.has(item.ruleId))
      .map((item) => item.targetId),
  );
  return claims.map((claim) =>
    claim.tier === 'advisory' && claim.kind === 'decision' && matchedPages.has(claim.pageId)
      ? {
          ...claim,
          tier: 'corroborated',
          tierReasons: [...claim.tierReasons, 'corroborated-by-drift-rule'],
        }
      : claim,
  );
}
