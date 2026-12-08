import { describe, expect, it, vi } from 'vitest';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { extractConfluenceStructuredMetadata } from '../../src/shared/context/adfMetadata';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import {
  DECISION_CHANGED_AFTER_WORK_DEDUCTION,
  DECISION_CHANGED_AFTER_WORK_RULE_ID,
  DECISION_SUPERSEDED_DEDUCTION,
  DECISION_SUPERSEDED_RULE_ID,
  evaluateDecisionDrift,
} from '../../src/shared/drift/decisionDrift';
import { extractPageCues, parseVersionStatusCue } from '../../src/shared/drift/pageCues';
import { evaluateReleaseRisk } from '../../src/shared/risk/engine';
import type {
  ConfluenceList,
  ConfluencePageData,
  ConfluenceVersion,
  ReleaseConfluenceResult,
} from '../../src/shared/types/confluence';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { makeConfluence, reference, reply } from '../fixtures/confluence';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

const origin = 'https://contextguard-dev.atlassian.net';
const collectedAt = '2026-12-08T10:00:00.000Z';
const adfDoc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });

function makeIssue(overrides: Partial<ReleaseIssue> = {}): ReleaseIssue {
  return {
    ...blockerIssue,
    labels: { state: 'available', value: [] },
    resolution: { state: 'available', value: null },
    updatedAt: '2026-12-08T08:00:00.000Z',
    descriptionReferences: referencesFor(document(textLink(pageUrl('229702')))),
    ...overrides,
  };
}

function pageData(overrides: Partial<ConfluencePageData> = {}): ConfluencePageData {
  return {
    title: { state: 'available', value: 'ADR-04: Refund Processing Architecture' },
    version: { state: 'available', value: 2 },
    ownerId: { state: 'available', value: 'owner-1' },
    modifiedAt: { state: 'available', value: '2026-12-08T09:30:00.000Z' },
    content: {
      state: 'available',
      text: 'Process refunds synchronously.',
      reasons: [],
    },
    classification: 'unverified',
    ...overrides,
  };
}

function completedConfluence(
  pageStates: Extract<ReleaseConfluenceResult, { state: 'completed' }>['pageStates'],
): ReleaseConfluenceResult {
  return {
    state: 'completed',
    collectedAt,
    totalReferences: pageStates.length,
    fetchedCount: pageStates.filter((s) => s.state === 'collected').length,
    cappedCount: 0,
    pageStates,
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
  };
}

describe('extractConfluenceStructuredMetadata and ConfluenceCollector integration', () => {
  it('extracts Page Properties macro, two-column tables, status macros, and headings while skipping blockquotes, code blocks, and mentions', () => {
    const adf = adfDoc(
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Decision' }],
      },
      {
        type: 'bodiedExtension',
        attrs: { extensionKey: 'details' },
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Type' }] }],
                  },
                  {
                    type: 'tableCell',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Architecture Decision Record' }],
                      },
                    ],
                  },
                ],
              },
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Status' }] }],
                  },
                  {
                    type: 'tableCell',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'status', attrs: { text: 'Superseded', color: 'Red' } }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        type: 'blockquote',
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'status', attrs: { text: 'Rejected', color: 'Red' } },
              { type: 'text', text: ' Quoted historical line' },
            ],
          },
        ],
      },
      {
        type: 'codeBlock',
        content: [{ type: 'text', text: 'Status: Deprecated' }],
      },
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Owner ' },
          { type: 'mention', attrs: { id: 'acc-1', text: '@SecretPerson' } },
          { type: 'text', text: ' approved transition' },
        ],
      },
    );

    const meta = extractConfluenceStructuredMetadata(adf);
    expect(meta).toBeDefined();
    expect(meta?.headings).toEqual([{ level: 2, text: 'Decision' }]);
    expect(meta?.pageProperties).toEqual([
      {
        key: 'Type',
        value: 'Architecture Decision Record',
        source: 'page-properties-macro',
        statusMacros: [],
      },
      {
        key: 'Status',
        value: 'Superseded',
        source: 'page-properties-macro',
        statusMacros: ['Superseded'],
      },
    ]);
    // Quoted Rejected macro inside blockquote was excluded.
    expect(meta?.statusMacros).toEqual([{ text: 'Superseded', color: 'Red', location: 'table' }]);
    // Mention display names are never captured into metadata prose.
    expect(JSON.stringify(meta)).not.toContain('@SecretPerson');
    expect(meta?.proseLines.join('\n')).not.toContain('Status: Deprecated');
  });

  it('collects structuredMetadata and sanitized version status cues without extra requests or leaking user info', async () => {
    const reader = makeConfluence();
    const adf = adfDoc(
      {
        type: 'paragraph',
        content: [{ type: 'status', attrs: { text: 'Superseded', color: 'Red' } }],
      },
      {
        type: 'heading',
        attrs: { level: 2 },
        content: [{ type: 'text', text: 'Context & Decision' }],
      },
    );
    vi.mocked(reader.read).mockImplementation(async (kind) => {
      if (kind === 'page') {
        return reply({
          id: '123',
          title: 'Gateway Approach',
          ownerId: 'account-secret-owner',
          version: { number: 3, createdAt: '2026-12-08T09:30:00.000Z' },
          body: { atlas_doc_format: { value: JSON.stringify(adf) } },
        });
      }
      if (kind === 'labels') {
        return reply({ results: [{ name: 'adr' }], _links: {} });
      }
      return reply({
        results: [
          {
            number: 3,
            createdAt: '2026-12-08T09:30:00.000Z',
            message: 'Refined replacement links',
            authorId: 'user-3',
          },
          {
            number: 2,
            createdAt: '2026-12-08T09:00:00.000Z',
            message: 'Status: Superseded by alice@secret.org',
            authorId: 'user-2',
          },
          {
            number: 1,
            createdAt: '2026-12-08T08:00:00.000Z',
            message: 'Initial ADR draft',
            authorId: 'user-1',
          },
        ],
        _links: {},
      });
    });

    const result = await new ConfluenceCollector(reader).collect(reference, origin, 'cloud-1');
    expect(reader.read).toHaveBeenCalledTimes(3);
    expect(result.page.state).toBe('available');
    if (result.page.state !== 'available') throw new Error('Expected available page');

    // Target classification invariant stays strictly 'unverified'.
    expect(result.page.data.classification).toBe('unverified');
    expect(result.page.data.structuredMetadata?.statusMacros).toEqual([
      { text: 'Superseded', color: 'Red', location: 'body' },
    ]);
    expect(result.page.data.structuredMetadata?.headings).toEqual([
      { level: 2, text: 'Context & Decision' },
    ]);
    expect(result.versions.state).toBe('available');
    if ('items' in result.versions) {
      expect(result.versions.items).toEqual([
        {
          number: 3,
          createdAt: { state: 'available', value: '2026-12-08T09:30:00.000Z' },
        },
        {
          number: 2,
          createdAt: { state: 'available', value: '2026-12-08T09:00:00.000Z' },
          statusCue: 'superseded',
          statusCueText: 'Version note: Superseded',
        },
        {
          number: 1,
          createdAt: { state: 'available', value: '2026-12-08T08:00:00.000Z' },
        },
      ]);
    }
    expect(JSON.stringify(result.versions)).not.toContain('alice@secret.org');
    expect(JSON.stringify(result.versions)).not.toContain('user-2');
  });
});

describe('extractPageCues precision, provenance, and false-positive controls', () => {
  it('prefers structured Page Properties and status macros over prose and preserves pageVersion provenance', () => {
    const adfMeta = extractConfluenceStructuredMetadata(
      adfDoc({
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Type' }] }],
              },
              {
                type: 'tableCell',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ADR' }] }],
              },
            ],
          },
          {
            type: 'tableRow',
            content: [
              {
                type: 'tableHeader',
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Status' }] }],
              },
              {
                type: 'tableCell',
                content: [
                  {
                    type: 'paragraph',
                    content: [{ type: 'status', attrs: { text: 'Deprecated', color: 'Yellow' } }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );

    const res = extractPageCues({
      title: 'Gateway Design Overview',
      version: 4,
      structuredMetadata: adfMeta,
      content: {
        state: 'available',
        text: 'Status: Rejected in prose fallback should come after structured cues.',
        reasons: [],
      },
    });

    expect(res.classificationBasis).toBe('decision');
    expect(res.supersededStatus).toBe('deprecated');
    expect(res.cues).toContainEqual({
      kind: 'page-property',
      sourceField: 'page-properties',
      role: 'classification',
      location: 'Metadata table: Type',
      matchedText: 'Type: ADR',
      pageVersion: 4,
      structured: true,
    });
    expect(res.cues).toContainEqual({
      kind: 'page-property',
      sourceField: 'page-properties',
      role: 'lifecycle-status',
      location: 'Metadata table: Status',
      matchedText: 'Status: Deprecated',
      pageVersion: 4,
      structured: true,
    });
  });

  it('prevents prose status fallback when structured Status Page Property is explicitly Accepted', () => {
    const adfMeta = extractConfluenceStructuredMetadata(
      adfDoc({
        type: 'bodiedExtension',
        attrs: { extensionKey: 'details' },
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Status' }] }],
                  },
                  {
                    type: 'tableCell',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Accepted' }] }],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );

    const res = extractPageCues({
      title: 'ADR-22: Structured Token Handling',
      version: 2,
      structuredMetadata: adfMeta,
      content: {
        state: 'available',
        text: 'Status: Superseded',
        reasons: [],
      },
    });

    expect(res.classificationBasis).toBe('decision');
    expect(res.supersededStatus).toBeUndefined();
  });

  it('retains bounded fallback without leaking trailing raw Confluence prose or emails', () => {
    const res = extractPageCues({
      title: 'ADR-33: Payment Queueing',
      version: 2,
      content: {
        state: 'available',
        text: 'Status: Superseded. Contact private.user@example.com about raw legacy rollout secrets.',
        reasons: [],
      },
    });
    expect(res.supersededStatus).toBe('superseded');
    const marker = res.cues.find((c) => c.kind === 'status-marker');
    expect(marker).toMatchObject({
      sourceField: 'content',
      location: 'Content status marker',
      matchedText: 'Status: Superseded',
      pageVersion: 2,
      structured: false,
    });
    expect(JSON.stringify(res)).not.toContain('private.user@example.com');
    expect(JSON.stringify(res)).not.toContain('rollout secrets');
  });

  it('rejects generic pages with common words as well as quoted, code-block, historical, or negated mentions', () => {
    const generic = extractPageCues({
      title: 'Weekly Team Sync on project decisions and requirements',
      version: 3,
      content: {
        state: 'available',
        text: [
          'Decision: we should review sprint retrospective items on Friday.',
          'Requirements for office snacks are open.',
          '> Status: Superseded',
          '"Status: Deprecated"',
          'Historical note: Status: Rejected in an early brainstorm.',
          '```',
          'Status: Superseded',
          '```',
          'Status: Not superseded by newer guidelines.',
          'This flow is no longer deprecated.',
        ].join('\n'),
        reasons: [],
      },
    });

    expect(generic.classificationBasis).toBe('unclassified');
    expect(generic.isDecisionOrSpec).toBe(false);
    expect(generic.supersededStatus).toBeUndefined();
    expect(generic.cues).toEqual([]);
  });

  it('does not treat incidental title words like deprecated or rejected as superseded status tags', () => {
    const res = extractPageCues({
      title: 'How to migrate deprecated payment webhooks and handle rejected cards',
      version: 1,
      content: { state: 'available', text: 'Migration guide.', reasons: [] },
    });
    expect(res.supersededStatus).toBeUndefined();
    expect(res.classificationBasis).toBe('unclassified');
  });

  it('parses bounded version-comment status cues safely', () => {
    expect(parseVersionStatusCue('Status: Superseded by ADR-52; notify team@example.com')).toEqual({
      status: 'superseded',
      matchedText: 'Version note: Superseded',
    });
    expect(parseVersionStatusCue('Not superseded yet')).toBeUndefined();
    expect(parseVersionStatusCue('"Status: Deprecated"')).toBeUndefined();
  });
});

describe('version-history awareness, false-positive controls, and engine integration', () => {
  it('identifies the earliest superseded version from version history without extra requests', () => {
    const todoIssue = makeIssue({
      id: '101',
      key: 'PAY-101',
      status: 'To Do',
      statusCategory: 'new',
    });
    const versions: ConfluenceList<ConfluenceVersion> = {
      state: 'available',
      items: [
        { number: 3, createdAt: { state: 'available', value: '2026-12-08T09:30:00.000Z' } },
        {
          number: 2,
          createdAt: { state: 'available', value: '2026-12-08T09:00:00.000Z' },
          statusCue: 'superseded',
          statusCueText: 'Version note: Superseded',
        },
        { number: 1, createdAt: { state: 'available', value: '2026-12-08T07:00:00.000Z' } },
      ],
      evidence: [],
      coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
      reasons: [],
    };
    const adfMeta = extractConfluenceStructuredMetadata(
      adfDoc({
        type: 'paragraph',
        content: [{ type: 'status', attrs: { text: 'Superseded', color: 'Red' } }],
      }),
    );

    const confluence = toConfluenceSourceResult(
      completedConfluence([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-101', issueUrl: '/browse/PAY-101', collectedAt },
          ],
          collectedAt,
          data: pageData({
            version: { state: 'available', value: 3 },
            structuredMetadata: adfMeta,
          }),
          labels: {
            state: 'available',
            items: ['adr'],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-labels' },
            reasons: [],
          },
          versions,
        },
      ]),
    );

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [todoIssue] }, { confluence }),
    );
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.findings).toHaveLength(1);
    const finding = report.findings[0]!;
    expect(finding.scoreImpact).toBe(DECISION_SUPERSEDED_DEDUCTION);
    expect(finding.explanation).toContain('v3');
    expect(finding.explanation).toContain('2026-12-08T09:30:00.000Z');
    expect(finding.explanation).toContain('Page status macro');
    expect(finding.explanation).toContain('PAY-101');
    expect(finding.explanation).toContain('first recorded in v2 (2026-12-08T09:00:00.000Z)');
    expect(report.evaluations[0]?.versionHistory).toMatchObject({
      availability: 'available',
      firstSupersededVersion: 2,
      firstSupersededAt: '2026-12-08T09:00:00.000Z',
    });
  });

  it('marks version-history evaluation not-evaluated when version history is partial or unavailable while preserving active findings', () => {
    const confluence = toConfluenceSourceResult(
      completedConfluence([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-101', issueUrl: '/browse/PAY-101', collectedAt },
          ],
          collectedAt,
          data: pageData({
            content: { state: 'available', text: 'Status: Deprecated', reasons: [] },
          }),
          labels: { state: 'not-requested' },
          versions: {
            state: 'partial',
            items: [
              { number: 2, createdAt: { state: 'available', value: '2026-12-08T09:30:00.000Z' } },
            ],
            evidence: [],
            coverage: { pagesRetrieved: 2, hasMore: true, scope: 'visible-page-versions' },
            reasons: ['page-limit'],
          },
        },
        {
          state: 'collected',
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-101', issueUrl: '/browse/PAY-101', collectedAt },
          ],
          collectedAt,
          data: pageData({
            title: { state: 'available', value: 'ADR-09: Clean Page With Missing Versions' },
            version: { state: 'available', value: 1 },
          }),
          labels: { state: 'not-requested' },
          versions: {
            state: 'unavailable',
            reason: 'upstream-error',
            attemptedAt: collectedAt,
          },
        },
      ]),
    );

    const todoWithBoth = makeIssue({
      id: '101',
      key: 'PAY-101',
      statusCategory: 'new',
      descriptionReferences: referencesFor(
        document(textLink(pageUrl('229702')), textLink(pageUrl('229703'))),
      ),
    });

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [todoWithBoth] }, { confluence }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]?.ruleId).toBe(DECISION_SUPERSEDED_RULE_ID);
    expect(report.notEvaluatedCount).toBe(2);
    expect(
      report.evaluations.filter((e) => e.outcome === 'not-evaluated').map((e) => e.reason),
    ).toEqual([
      expect.stringContaining('version history is partial (page-limit)'),
      expect.stringContaining('version history is unavailable (upstream-error)'),
    ]);
  });

  it('never fires drift for ordinary requirement pages without lifecycle markers, v1 pages, or pre-work edits', () => {
    const inProgress = makeIssue({
      id: '101',
      key: 'PAY-101',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      updatedAt: '2026-12-08T10:00:00.000Z',
      descriptionReferences: referencesFor(
        document(textLink(pageUrl('229702')), textLink(pageUrl('229703'))),
      ),
    });
    const fullHistory = (num: number, at: string): ConfluenceList<ConfluenceVersion> => ({
      state: 'available',
      items: [{ number: num, createdAt: { state: 'available', value: at } }],
      evidence: [],
      coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
      reasons: [],
    });

    const confluence = toConfluenceSourceResult(
      completedConfluence([
        // Ordinary requirement page modified BEFORE active work updated, even at v2
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-101', issueUrl: '/browse/PAY-101', collectedAt },
          ],
          collectedAt,
          data: pageData({
            title: { state: 'available', value: 'Product Requirements: Checkout Validation' },
            version: { state: 'available', value: 2 },
            modifiedAt: { state: 'available', value: '2026-12-08T09:00:00.000Z' },
            content: {
              state: 'available',
              text: 'Historically an older concept was rejected; current requirements stand.',
              reasons: [],
            },
          }),
          labels: {
            state: 'available',
            items: ['requirements'],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-labels' },
            reasons: [],
          },
          versions: fullHistory(2, '2026-12-08T09:00:00.000Z'),
        },
        // Version 1 ADR even with modifiedAt after active issue update
        {
          state: 'collected',
          pageId: '229703',
          url: '/wiki/pages/viewpage.action?pageId=229703',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-101', issueUrl: '/browse/PAY-101', collectedAt },
          ],
          collectedAt,
          data: pageData({
            title: { state: 'available', value: 'ADR-10: Idempotency Key Spec' },
            version: { state: 'available', value: 1 },
            modifiedAt: { state: 'available', value: '2026-12-08T11:00:00.000Z' },
          }),
          labels: {
            state: 'available',
            items: ['adr'],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-labels' },
            reasons: [],
          },
          versions: fullHistory(1, '2026-12-08T11:00:00.000Z'),
        },
      ]),
    );

    const report = evaluateDecisionDrift(
      assembleReleaseContext({ ...blockerContext, issues: [inProgress] }, { confluence }),
    );
    expect(report.findings).toEqual([]);
    expect(report.evaluatedCount).toBe(2);
    expect(report.notEvaluatedCount).toBe(0);
    expect(report.suppressedStalePageIds).toEqual([]);
  });

  it('integrates with evaluateReleaseRisk preserving unverified classification, post-work version details, and overlap suppression', () => {
    const doneAndInProgressA = makeIssue({
      id: '101',
      key: 'PAY-1',
      status: 'Done',
      statusCategory: 'done',
      updatedAt: '2026-12-08T08:00:00.000Z',
    });
    const inProgressB = makeIssue({
      id: '102',
      key: 'PAY-2',
      status: 'In Progress',
      statusCategory: 'indeterminate',
      updatedAt: '2026-12-08T08:30:00.000Z',
    });

    const meta = extractConfluenceStructuredMetadata(
      adfDoc({
        type: 'bodiedExtension',
        attrs: { extensionKey: 'details' },
        content: [
          {
            type: 'table',
            content: [
              {
                type: 'tableRow',
                content: [
                  {
                    type: 'tableHeader',
                    content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Type' }] }],
                  },
                  {
                    type: 'tableCell',
                    content: [
                      {
                        type: 'paragraph',
                        content: [{ type: 'text', text: 'Architecture Decision Record' }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      }),
    );

    const confluence = toConfluenceSourceResult(
      completedConfluence([
        {
          state: 'collected',
          pageId: '229702',
          url: '/wiki/pages/viewpage.action?pageId=229702',
          referencedBy: [
            { issueId: '101', issueKey: 'PAY-1', issueUrl: '/browse/PAY-1', collectedAt },
            { issueId: '102', issueKey: 'PAY-2', issueUrl: '/browse/PAY-2', collectedAt },
          ],
          collectedAt,
          data: pageData({
            title: { state: 'available', value: 'Gateway Settlement Approach' },
            version: { state: 'available', value: 3 },
            modifiedAt: { state: 'available', value: '2026-12-08T09:45:00.000Z' },
            structuredMetadata: meta,
          }),
          labels: { state: 'not-requested' },
          versions: {
            state: 'available',
            items: [
              { number: 3, createdAt: { state: 'available', value: '2026-12-08T09:45:00.000Z' } },
              { number: 2, createdAt: { state: 'available', value: '2026-12-08T09:00:00.000Z' } },
              { number: 1, createdAt: { state: 'available', value: '2026-12-08T07:00:00.000Z' } },
            ],
            evidence: [],
            coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
            reasons: [],
          },
        },
      ]),
    );

    const context = assembleReleaseContext(
      { ...blockerContext, issues: [doneAndInProgressA, inProgressB] },
      { confluence },
    );
    // ConfluencePage.classification remains strictly 'unverified'.
    expect(context.pages[0]?.classification).toBe('unverified');

    const report = evaluateReleaseRisk(context);
    expect(report.confidenceScore).toBe(90); // -10 for decision-changed-after-work; stale-requirement (-5) suppressed!
    expect(report.findings.some((f) => f.id === 'stale-requirement:229702')).toBe(false);
    const driftFinding = report.findings.find(
      (f) => f.ruleId === DECISION_CHANGED_AFTER_WORK_RULE_ID,
    );
    expect(driftFinding).toMatchObject({ scoreImpact: DECISION_CHANGED_AFTER_WORK_DEDUCTION });
    expect(driftFinding?.explanation).toContain('v3 (2026-12-08T09:45:00.000Z)');
    expect(driftFinding?.explanation).toContain('Page Properties: Type');
    expect(driftFinding?.explanation).toContain('PAY-2');
    expect(driftFinding?.explanation).toContain(
      'In Progress issue PAY-2 was last updated before the page change. PAY-2 last updated at 2026-12-08T08:30:00.000Z (post-work versions: v2, v3).',
    );
    expect(report.driftEvaluations?.[0]).toMatchObject({
      targetId: '229702',
      pageClassification: 'decision',
      pageVersion: 3,
      versionHistory: expect.objectContaining({
        postWorkVersions: [2, 3],
        postWorkByIssue: [
          {
            issueKey: 'PAY-2',
            issueUpdatedAt: '2026-12-08T08:30:00.000Z',
            versions: [2, 3],
            coverage: 'complete',
          },
        ],
      }),
    });
  });
});
