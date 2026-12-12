import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import { assembleReleaseContext } from '../../src/shared/context/releaseContext';
import { buildClaimInput } from '../../src/shared/semantic/claimInput';
import { validateClaimOutput } from '../../src/shared/semantic/claimSchema';
import { applyDriftCorroboration, tierClaim } from '../../src/shared/semantic/claimReview';
import { blockerContext } from '../fixtures/releaseContext';
import { claimSource, validReply } from '../fixtures/semanticClaims';

const sourceFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(ts|tsx)$/.test(file))
    .map((file) => join(dir, file));

describe('semantic claim candidates never affect deterministic scoring or storage', () => {
  it('the risk engine, drift rules, snapshot logic and KVS storage never import semantic modules', () => {
    const guarded = [
      ...sourceFiles('src/shared/risk'),
      ...sourceFiles('src/shared/drift'),
      ...sourceFiles('src/shared/snapshot'),
      ...sourceFiles('src/backend/storage'),
    ];
    expect(guarded.length).toBeGreaterThan(5);
    for (const file of guarded) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/semantic|semanticClaims|claimReview/);
    }
  });

  it('producing and tiering candidates leaves the release report and score unchanged', () => {
    const context = assembleReleaseContext(blockerContext);
    const before = evaluateReleaseRisk(context);
    const built = buildClaimInput(claimSource());
    if (built.state !== 'ready') throw new Error('fixture not ready');
    const validated = validateClaimOutput(validReply(built.input), built.input);
    if (validated.state !== 'valid') throw new Error('fixture invalid');
    const candidates = applyDriftCorroboration(
      validated.claims.map((claim) => tierClaim(claim, built.input)),
      before.driftEvaluations ?? [],
    );
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => candidate.scoreImpact === 0)).toBe(true);
    const after = evaluateReleaseRisk(context);
    expect(after).toEqual(before);
    expect(JSON.stringify(after)).not.toMatch(/semantic|claims\.v1|AI candidate/);
  });
});
