import { describe, expect, it } from 'vitest';
import { assembleReleaseContext, sourceHasData } from '../../src/shared/context/releaseContext';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import type { ConfluenceContext, GraphContext, SourceResult } from '../../src/shared/types/context';
import type { EvidenceLink } from '../../src/shared/types/evidence';

const at = blockerIssue.collectedAt;
const linkType = { id: '10', name: 'Custom', inward: 'receives from', outward: 'supplies to' };
const context = (key: string) =>
  normalizeJiraContext(
    {
      reporter: { accountId: 'same-account', displayName: 'Fixture person' },
      issuelinks: [{ id: '20', type: linkType, outwardIssue: { id: '201', key: 'OTHER-1' } }],
    },
    key,
    at,
  );
const source: EvidenceLink = {
  id: 'page:229702',
  source: 'confluence',
  type: 'confluence-page',
  label: 'Fixture page',
  objectKey: '229702',
  collectedAt: '2026-11-07T13:00:00.000Z',
  sourceVersion: 2,
};
const confluence: SourceResult<ConfluenceContext> = {
  state: 'available',
  data: {
    pages: [
      {
        id: '229702',
        title: 'Decision in title is not classification',
        version: 2,
        content: { state: 'unavailable', reason: 'missing' },
        labels: { state: 'available', value: [] },
        ownerId: { state: 'unavailable', reason: 'missing' },
        modifiedAt: { state: 'unavailable', reason: 'missing' },
        classification: 'unverified',
        classificationEvidence: [],
        evidence: [source],
      },
    ],
    decisions: [],
    requirements: [],
  },
  collectedAt: source.collectedAt,
  coverage: { hasMore: false, scope: 'explicitly-referenced-pages' },
};

describe('normalized release context assembly', () => {
  it('assembles Jira-only observations with unavailable sources rather than known-empty source success', () => {
    const result = assembleReleaseContext(blockerContext);
    expect(result.releaseId).toBe('version:10000');
    expect(result.sources.jira).toMatchObject({
      state: 'available',
      data: { issues: [blockerIssue] },
    });
    expect(result.sources.confluence).toEqual({
      state: 'unavailable',
      reason: 'not-requested',
    });
    expect(result.sources.bitbucket).toEqual({ state: 'unavailable', reason: 'not-connected' });
    expect(result.sources.teamworkGraph).toEqual({
      state: 'unavailable',
      reason: 'access-not-approved',
    });
    expect(result.evidence).toMatchObject([
      { source: 'jira', collectedAt: at, url: '/browse/PAY-1' },
    ]);
    expect(result).not.toHaveProperty('score');
    expect(result).not.toHaveProperty('verdict');
  });

  it('deduplicates issues and people by source identity while preserving source evidence', () => {
    const first = { ...blockerIssue, jiraContext: context('PAY-1') };
    const second = {
      ...blockerIssue,
      id: '102',
      key: 'PAY-2',
      evidence: { ...blockerIssue.evidence, objectKey: 'PAY-2', url: '/browse/PAY-2' },
      jiraContext: context('PAY-2'),
    };
    const result = assembleReleaseContext({
      ...blockerContext,
      issues: [first, second, { ...first, summary: 'Latest retrieved duplicate' }],
    });
    expect(result.issues).toHaveLength(2);
    expect(result.issues[0]?.summary).toBe('Latest retrieved duplicate');
    expect(result.people).toHaveLength(1);
    expect(result.people[0]?.evidence.map((item) => item.objectKey)).toEqual(['PAY-1', 'PAY-2']);
    expect(result.relationships).toHaveLength(2);
    expect(result.dependencies).toEqual([]);
    expect(result.sources.teamworkGraph.state).toBe('unavailable');
  });

  it('keeps page coverage partial for continuation/more-page observations and keeps collection times', () => {
    for (const coverage of [
      { ...blockerContext.coverage, hasMore: true },
      { ...blockerContext.coverage, startedFromFirstPage: false },
    ]) {
      const result = assembleReleaseContext({ ...blockerContext, coverage });
      expect(result.sources.jira.state).toBe('partial');
      expect(result.coverage).toEqual(coverage);
      expect(result.collectionWindow).toEqual({
        firstCollectedAt: coverage.firstCollectedAt,
        lastCollectedAt: coverage.lastCollectedAt,
      });
    }
  });

  it('assembles normalized optional source evidence without promoting a page title/link into a decision', () => {
    const graph: SourceResult<GraphContext> = {
      state: 'partial',
      data: { people: [], teams: [], dependencies: [], relationships: [] },
      collectedAt: '2026-11-07T12:00:00.000Z',
      coverage: { hasMore: true, scope: 'queried-relationships' },
    };
    const result = assembleReleaseContext(blockerContext, {
      confluence,
      teamworkGraph: graph,
      bitbucket: {
        state: 'available',
        data: [],
        collectedAt: '2026-11-07T12:30:00.000Z',
        coverage: { hasMore: false, scope: 'configured-repositories' },
      },
    });
    expect(result.pages).toHaveLength(1);
    expect(result.decisions).toEqual([]);
    expect(result.requirements).toEqual([]);
    expect(result.pages[0]?.classification).toBe('unverified');
    expect(result.sources.teamworkGraph).toBe(graph);
    expect(result.evidence).toContainEqual(source);
    expect(result.collectionWindow.lastCollectedAt).toBe(source.collectedAt);
  });

  it('does not retain old source data or present a failed attempt timestamp as successful collection', () => {
    const failedAt = '2026-11-07T15:00:00.000Z';
    const result = assembleReleaseContext(blockerContext, {
      confluence: { state: 'denied', code: 'PERMISSION_DENIED', attemptedAt: failedAt },
    });
    expect(result.pages).toEqual([]);
    expect(result.sources.confluence).not.toHaveProperty('collectedAt');
    expect(sourceHasData(result.sources.confluence)).toBe(false);
    expect(result.collectionWindow.lastCollectedAt).toBe(at);
  });
});
