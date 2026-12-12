import { describe, expect, it } from 'vitest';
import { buildClaimInput } from '../../src/shared/semantic/claimInput';
import { validateClaimOutput, type ValidatedClaim } from '../../src/shared/semantic/claimSchema';
import {
  applyDriftCorroboration,
  confidenceLabel,
  tierClaim,
} from '../../src/shared/semantic/claimReview';
import type { DriftEvaluation } from '../../src/shared/types/drift';
import type { ClaimExtractionInput } from '../../src/shared/types/semanticClaims';
import { claimSource, validReply } from '../fixtures/semanticClaims';

function input(): ClaimExtractionInput {
  const built = buildClaimInput(claimSource());
  if (built.state !== 'ready') throw new Error('fixture not ready');
  return built.input;
}
function claim(overrides: Partial<ValidatedClaim> = {}): ValidatedClaim {
  const result = validateClaimOutput(validReply(input()), input());
  if (result.state !== 'valid') throw new Error('fixture invalid');
  return { ...result.claims[0]!, relations: [], ...overrides };
}
// The "Decision" Page Properties row (prop:2) reads "Decision: Refunds settle within 5 business days".
const structured = {
  sourceLocation: 'h:2',
  evidenceExcerpt: 'Decision',
  object: '5 business days',
};

describe('tierClaim', () => {
  it('never lets the model raise a tier: low confidence is always needs-review', () => {
    const tiered = tierClaim(claim({ ...structured, confidence: 0.5 }), input());
    expect(tiered).toMatchObject({
      tier: 'needs-review',
      tierReasons: ['low-confidence'],
      confidenceLabel: 'low',
      scoreImpact: 0,
    });
  });

  it('keeps prose-only claims and conflicts in needs-review even at high confidence', () => {
    const prose = tierClaim(claim({ confidence: 0.99 }), input());
    expect(prose.tier).toBe('needs-review');
    expect(prose.tierReasons).toEqual(['prose-only']);
    const conflict = tierClaim(
      claim({
        ...structured,
        confidence: 0.99,
        relations: [
          {
            issueKey: 'PAY-11',
            relation: 'contradicts',
            issueLocation: 'jira:PAY-11:ac',
            issueExcerpt: 'Refunds must be instant',
            rationale: 'r',
          },
        ],
      }),
      input(),
    );
    expect(conflict).toMatchObject({ tier: 'needs-review', tierReasons: ['possible-conflict'] });
    expect(conflict.relations[0]).toMatchObject({
      issueUrl: '/browse/PAY-11',
      issueLocationLabel: 'PAY-11 acceptance criteria',
    });
  });

  it('marks truncated input as needs-review', () => {
    const truncated = input();
    truncated.disclosure.truncated = true;
    expect(tierClaim(claim({ ...structured, confidence: 0.95 }), truncated).tierReasons).toEqual([
      'input-truncated',
    ]);
  });

  it('corroborates a confident structured claim only from a different metadata segment', () => {
    const corroborated = tierClaim(claim({ ...structured, confidence: 0.9 }), input());
    expect(corroborated).toMatchObject({
      tier: 'corroborated',
      tierReasons: ['structured-source', 'corroborated-by-page-metadata'],
      confidenceLabel: 'high',
      sourceLabel: 'Heading 2 (H2)',
    });
    const advisory = tierClaim(
      claim({ ...structured, object: 'quarterly audit', confidence: 0.75 }),
      input(),
    );
    expect(advisory).toMatchObject({
      tier: 'advisory',
      tierReasons: ['structured-source'],
      confidenceLabel: 'medium',
    });
    // A claim drawn from the property row itself does not corroborate itself.
    const self = tierClaim(
      claim({
        sourceLocation: 'prop:2',
        evidenceExcerpt: 'Refunds settle within 5 business days',
        object: 'Refunds settle within 5 business days',
        confidence: 0.9,
      }),
      input(),
    );
    expect(self.tier).toBe('advisory');
  });

  it('labels confidence without changing tiers', () => {
    expect([0.2, 0.69, 0.7, 0.84, 0.85, 1].map(confidenceLabel)).toEqual([
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
    ]);
  });
});

describe('applyDriftCorroboration', () => {
  const evaluation = (ruleId: DriftEvaluation['ruleId'], targetId = '123'): DriftEvaluation => ({
    ruleId,
    targetId,
    outcome: 'match',
    finding: {} as never,
  });

  it('promotes only advisory decision claims on a page a deterministic drift rule matched', () => {
    const advisory = tierClaim(
      claim({ ...structured, object: 'quarterly audit', confidence: 0.8 }),
      input(),
    );
    const needsReview = tierClaim(claim({ confidence: 0.4 }), input());
    const requirement = { ...advisory, kind: 'requirement' as const };
    const [promoted, untouched, notDecision] = applyDriftCorroboration(
      [advisory, needsReview, requirement],
      [evaluation('decision-superseded')],
    );
    expect(promoted).toMatchObject({
      tier: 'corroborated',
      tierReasons: ['structured-source', 'corroborated-by-drift-rule'],
      scoreImpact: 0,
    });
    expect(untouched).toEqual(needsReview);
    expect(notDecision).toEqual(requirement);
  });

  it('ignores other pages, other rules and non-matches', () => {
    const advisory = tierClaim(
      claim({ ...structured, object: 'quarterly audit', confidence: 0.8 }),
      input(),
    );
    const result = applyDriftCorroboration(
      [advisory],
      [
        evaluation('decision-superseded', '999'),
        evaluation('done-work-unready-dependency'),
        { ruleId: 'decision-changed-after-work', targetId: '123', outcome: 'no-match' },
      ],
    );
    expect(result[0]!.tier).toBe('advisory');
  });
});
