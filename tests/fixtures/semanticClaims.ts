import { vi } from 'vitest';
import { extractConfluenceStructuredMetadata } from '../../src/shared/context/adfMetadata';
import { extractJiraText } from '../../src/shared/context/adfText';
import type { ClaimIssueFacts, ClaimInputSource } from '../../src/shared/semantic/claimInput';
import type { ClaimModel, ClaimModelResponse } from '../../src/backend/ai/claimModel';
import type { ConfluencePageData } from '../../src/shared/types/confluence';
import {
  CLAIM_SCHEMA_VERSION,
  type ClaimExtractionInput,
} from '../../src/shared/types/semanticClaims';

// Synthetic content only; no real Confluence page or Jira issue is read by any fixture.
export const collectedAt = '2026-12-12T10:00:00.000Z';

export const text = (value: string) => ({ type: 'text', text: value });
export const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
export const heading = (level: number, value: string) => ({
  type: 'heading',
  attrs: { level },
  content: [text(value)],
});
export const mention = (name: string) => ({
  type: 'mention',
  attrs: { id: '557058:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', text: name },
});
export const codeBlock = (value: string) => ({ type: 'codeBlock', content: [text(value)] });
export const blockquote = (value: string) => ({
  type: 'blockquote',
  content: [paragraph(text(value))],
});
const cell = (type: 'tableHeader' | 'tableCell', ...content: unknown[]) => ({
  type,
  content: [paragraph(...content)],
});
export const pageProperties = (rows: [string, unknown][]) => ({
  type: 'bodiedExtension',
  attrs: { extensionKey: 'details' },
  content: [
    {
      type: 'table',
      content: rows.map(([key, value]) => ({
        type: 'tableRow',
        content: [
          cell('tableHeader', text(key)),
          cell('tableCell', typeof value === 'string' ? text(value) : value),
        ],
      })),
    },
  ],
});
export const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });

/** An ADR page: Page Properties, headings, prose, plus content that must never be sent. */
export const adrDocument = doc(
  heading(1, 'ADR-7 Refund settlement'),
  pageProperties([
    ['Status', 'Accepted'],
    ['Decision', 'Refunds settle within 5 business days'],
  ]),
  heading(2, 'Decision'),
  paragraph(text('Refunds settle within 5 business days through the batch processor.')),
  paragraph(text('Owner: '), mention('Dana Example'), text(' approved this on review.')),
  paragraph(
    text('Contact ops@example.com or see https://example.com/runbook?token=abc for details.'),
  ),
  blockquote('Status: Superseded by ADR-9 (quoted history, never sent)'),
  codeBlock('const secret = "Status: Deprecated" // never sent'),
);

export function pageDataFor(
  document: unknown,
  version = 3,
  title = 'ADR-7 Refund settlement',
): ConfluencePageData {
  return {
    title: { state: 'available', value: title },
    version: { state: 'available', value: version },
    ownerId: { state: 'available', value: '557058:ffffffff-1111-2222-3333-444444444444' },
    modifiedAt: { state: 'available', value: '2026-12-10T09:00:00.000Z' },
    content: extractJiraText(document),
    classification: 'unverified',
    structuredMetadata: extractConfluenceStructuredMetadata(document),
  };
}

export const issueFacts = (
  key: string,
  ac: string | null = 'Refunds must be instant for card payments.',
): ClaimIssueFacts => ({
  issueId: String(100 + Number(key.split('-')[1])),
  issueKey: key,
  issueUrl: `/browse/${key}`,
  summary: `Implement refund flow ${key}`,
  status: 'In Progress',
  statusCategory: 'indeterminate',
  acceptanceCriteria: ac === null ? { state: 'not-found' } : { state: 'available', text: ac },
});

export function claimSource(overrides: Partial<ClaimInputSource> = {}): ClaimInputSource {
  return {
    pageId: '123',
    pageUrl: '/wiki/spaces/PAY/pages/123',
    data: pageDataFor(adrDocument),
    labels: {
      state: 'available',
      items: ['adr', 'payments'],
      evidence: [],
      coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-labels' },
      reasons: [],
    },
    versions: {
      state: 'available',
      items: [{ number: 3, createdAt: { state: 'available', value: collectedAt } }],
      evidence: [],
      coverage: { pagesRetrieved: 1, hasMore: false, scope: 'visible-page-versions' },
      reasons: [],
    },
    issues: [issueFacts('PAY-11')],
    jiraHasMore: false,
    jiraDescriptionsPartial: false,
    ...overrides,
  };
}

export const segmentText = (input: ClaimExtractionInput, id: string) => {
  const segment = input.segments.find((item) => item.id === id);
  if (!segment) throw new Error(`Missing fixture segment ${id}`);
  return segment.text;
};

/** A well-formed model reply quoting real segments of `input`. */
export function validReply(input: ClaimExtractionInput, claims?: unknown[]) {
  return JSON.stringify({
    schemaVersion: CLAIM_SCHEMA_VERSION,
    pageId: input.pageId,
    pageVersion: input.pageVersion,
    claims: claims ?? [
      {
        id: 'c1',
        subject: 'Refunds',
        predicate: 'settle within',
        object: '5 business days',
        constraint: 'through the batch processor',
        kind: 'decision',
        sourceLocation: 'p:1',
        evidenceExcerpt: 'Refunds settle within 5 business days',
        confidence: 0.92,
        relations: [
          {
            issueKey: 'PAY-11',
            relation: 'contradicts',
            issueLocation: 'jira:PAY-11:ac',
            issueExcerpt: 'Refunds must be instant',
            rationale: 'The page decides a 5-day settlement; the issue requires instant refunds.',
          },
        ],
      },
    ],
  });
}

export function fakeModel(
  response: ClaimModelResponse | (() => Promise<ClaimModelResponse>),
): ClaimModel & {
  complete: ReturnType<typeof vi.fn>;
} {
  return {
    configured: true,
    label: 'Fake test model',
    complete: vi.fn(typeof response === 'function' ? response : async () => response),
  };
}
