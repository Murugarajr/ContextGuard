import { describe, expect, it } from 'vitest';
import { extractAcceptanceCriteria, extractJiraText } from '../../src/shared/context/adfText';
import { buildClaimInput } from '../../src/shared/semantic/claimInput';
import {
  extractConfluenceStructuredMetadata,
  MAX_KEY_CHARS,
  MAX_PROSE_LINE_CHARS,
  MAX_SNIPPET_CHARS,
} from '../../src/shared/context/adfMetadata';
import { extractPageCues } from '../../src/shared/drift/pageCues';
import { validateClaimOutput } from '../../src/shared/semantic/claimSchema';
import { tierClaim } from '../../src/shared/semantic/claimReview';
import { claimIssueFacts } from '../../src/backend/collectors/jira.claimFacts';
import { normalizeJiraIssue } from '../../src/backend/collectors/jira.normalization';
import { CLAIM_LIMITS } from '../../src/shared/types/semanticClaims';
import { issue } from '../fixtures/jira';
import {
  adrDocument,
  claimSource,
  codeBlock,
  doc,
  heading,
  issueFacts,
  mention,
  pageDataFor,
  pageProperties,
  paragraph,
  segmentText,
  text,
  validReply,
} from '../fixtures/semanticClaims';

function ready(source = claimSource()) {
  const built = buildClaimInput(source);
  if (built.state !== 'ready') throw new Error(`Expected ready input, got ${built.reason}`);
  return built.input;
}

describe('extractJiraText opt-in claim variants', () => {
  const description = doc(
    heading(2, 'Acceptance criteria'),
    paragraph(text('Refunds are instant. Reviewed by '), mention('Dana Example'), text('.')),
    codeBlock('curl -H "Authorization: secret"'),
  );

  it('keeps the default behaviour unchanged for deterministic rules', () => {
    const plain = extractJiraText(description);
    expect(plain.state === 'available' && plain.text).toContain('Dana Example');
    expect(plain.state === 'available' && plain.text).toContain('curl');
    const criteria = extractAcceptanceCriteria(description, plain);
    expect(criteria.state === 'available' && criteria.text).toContain('Dana Example');
  });

  it('replaces mentions with [person] and omits code blocks only when asked', () => {
    const options = { mentions: 'placeholder', codeBlocks: 'omit' } as const;
    const claimText = extractJiraText(description, true, undefined, options);
    const criteria = extractAcceptanceCriteria(description, claimText, options);
    expect(criteria).toEqual({
      state: 'available',
      text: 'Refunds are instant. Reviewed by [person].',
      basis: 'explicit-description-heading',
    });
  });

  it('derives claim issue facts from the raw description without names or code', () => {
    const raw = { ...issue, fields: { ...issue.fields, description } };
    const facts = claimIssueFacts(raw, normalizeJiraIssue(raw, '2026-12-12T10:00:00.000Z'));
    expect(facts).toMatchObject({
      issueKey: 'PAY-1',
      summary: 'Verify refund receipt',
      status: 'In progress',
      acceptanceCriteria: {
        state: 'available',
        text: 'Refunds are instant. Reviewed by [person].',
      },
    });
    expect(JSON.stringify(facts)).not.toMatch(/Dana|curl|assignee/);
  });
});

describe('buildClaimInput', () => {
  it('sends only allowlisted, sanitised segments with stable IDs', () => {
    const input = ready();
    const ids = input.segments.map((segment) => segment.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'page.title',
        'prop:1',
        'prop:2',
        'label:1',
        'h:1',
        'p:1',
        'jira:PAY-11:summary',
        'jira:PAY-11:status',
        'jira:PAY-11:ac',
      ]),
    );
    expect(segmentText(input, 'prop:1')).toBe('Status: Accepted');
    expect(segmentText(input, 'p:1')).toBe(
      'Refunds settle within 5 business days through the batch processor.',
    );
    const sent = JSON.stringify(input.segments);
    // Mentions, quoted history, code, owner IDs, emails and URLs never reach the model.
    expect(sent).not.toMatch(
      /Dana|Superseded by ADR-9|const secret|Deprecated|557058|ops@example|https?:/,
    );
    expect(sent).toContain('[redacted:email]');
    expect(input.disclosure.redactions).toEqual({ email: 1, url: 1 });
    expect(input.disclosure).toMatchObject({
      truncated: false,
      issues: [{ issueKey: 'PAY-11', acceptanceCriteria: 'sent' }],
      labels: 'sent',
      versionHistory: 'complete',
      omittedIssues: 0,
    });
    expect(input).toMatchObject({
      pageId: '123',
      pageVersion: 3,
      modifiedAt: '2026-12-10T09:00:00.000Z',
    });
  });

  it('discloses partial history, missing labels, AC states and partial Jira coverage', () => {
    const input = ready(
      claimSource({
        labels: { state: 'unavailable', reason: 'access-denied', attemptedAt: 'x' },
        versions: {
          state: 'available',
          items: [],
          evidence: [],
          coverage: { pagesRetrieved: 2, hasMore: true, scope: 'visible-page-versions' },
          reasons: [],
        },
        issues: [
          issueFacts('PAY-11', null),
          { ...issueFacts('PAY-12'), acceptanceCriteria: { state: 'unavailable' } },
        ],
        jiraHasMore: true,
      }),
    );
    expect(input.disclosure).toMatchObject({
      labels: 'unavailable',
      versionHistory: 'partial',
      jiraHasMore: true,
      issues: [
        { issueKey: 'PAY-11', acceptanceCriteria: 'not-found' },
        { issueKey: 'PAY-12', acceptanceCriteria: 'unavailable' },
      ],
    });
    expect(input.segments.some((segment) => segment.id.startsWith('label:'))).toBe(false);
    expect(input.segments.some((segment) => segment.id.endsWith(':ac'))).toBe(false);
  });

  it('caps referencing issues and flags truncation', () => {
    const issues = Array.from({ length: CLAIM_LIMITS.issuesPerPage + 2 }, (_, index) =>
      issueFacts(`PAY-${20 + index}`),
    );
    const input = ready(claimSource({ issues }));
    expect(input.disclosure.issues).toHaveLength(CLAIM_LIMITS.issuesPerPage);
    expect(input.disclosure.omittedIssues).toBe(2);
    expect(input.disclosure.truncationReasons).toContain('issue-limit');
  });

  it('applies the prose budget and the total budget in the fixed trim order', () => {
    const line = 'Refund rule '.repeat(19).trim(); // ~227 chars, under the per-segment cap
    const prose = Array.from({ length: 120 }, (_, index) => paragraph(text(`${index} ${line}`)));
    const longAc = 'Must settle instantly. '.repeat(120);
    const input = ready(
      claimSource({
        data: pageDataFor(doc(heading(1, 'Spec'), ...prose)),
        issues: Array.from({ length: 5 }, (_, index) => issueFacts(`PAY-${30 + index}`, longAc)),
      }),
    );
    const proseChars = input.segments
      .filter((s) => s.kind === 'prose')
      .reduce((n, s) => n + s.text.length, 0);
    expect(proseChars).toBeLessThanOrEqual(CLAIM_LIMITS.proseCharacters);
    expect(input.disclosure.characters).toBeLessThanOrEqual(CLAIM_LIMITS.inputCharacters);
    expect(input.disclosure.truncationReasons).toEqual(
      expect.arrayContaining(['prose-budget', 'input-budget', 'segment-limit']),
    );
    // Prose was trimmed before any acceptance criteria were dropped.
    expect(input.disclosure.issues.every((item) => item.acceptanceCriteria === 'sent')).toBe(true);
    expect(input.disclosure.droppedSegments).toBeGreaterThan(0);
  });

  it('drops acceptance criteria from the last issue first once prose is exhausted', () => {
    // No prose: 40 headings and 30 Page Properties rows (about 13k chars) plus five 2,000-char
    // acceptance criteria sections exceed the 20,000-char budget, so AC must be trimmed.
    const headings = Array.from({ length: 40 }, (_, index) =>
      heading(2, `${index} ${'Heading '.repeat(25)}`),
    );
    const rows = Array.from(
      { length: 30 },
      (_, index) =>
        [`Key ${index} ${'k'.repeat(50)}`, `${'Value '.repeat(40)}`] as [string, string],
    );
    const input = ready(
      claimSource({
        data: pageDataFor(doc(...headings, pageProperties(rows))),
        issues: Array.from({ length: 5 }, (_, index) =>
          issueFacts(`PAY-${40 + index}`, 'Must settle instantly. '.repeat(100)),
        ),
      }),
    );
    expect(input.segments.some((segment) => segment.kind === 'prose')).toBe(false);
    expect(input.disclosure.characters).toBeLessThanOrEqual(CLAIM_LIMITS.inputCharacters);
    const states = input.disclosure.issues.map((item) => item.acceptanceCriteria);
    expect(states[0]).toBe('sent');
    expect(states.at(-1)).toBe('dropped');
    const firstDropped = states.indexOf('dropped');
    expect(states.slice(firstDropped).every((state) => state === 'dropped')).toBe(true);
    expect(states.slice(0, firstDropped).every((state) => state === 'sent')).toBe(true);
    // Issues themselves (summary and status) are kept while only AC is trimmed.
    expect(input.segments.filter((segment) => segment.kind === 'jira-summary')).toHaveLength(5);
  });

  it('refuses pages without parsed structure or with nothing analyzable', () => {
    const noMetadata = { ...pageDataFor(adrDocument), structuredMetadata: undefined };
    expect(buildClaimInput(claimSource({ data: noMetadata }))).toEqual({
      state: 'empty',
      reason: 'content-unavailable',
    });
    const onlyCode = pageDataFor(doc(codeBlock('Status: Deprecated')), 2, '');
    expect(buildClaimInput(claimSource({ data: onlyCode }))).toEqual({
      state: 'empty',
      reason: 'no-analyzable-content',
    });
  });

  it('flags truncation inherited from collection', () => {
    const data = pageDataFor(adrDocument);
    data.structuredMetadata = { ...data.structuredMetadata!, truncated: true };
    const input = ready(claimSource({ data }));
    expect(input.disclosure.truncated).toBe(true);
    expect(input.disclosure.truncationReasons).toContain('source-metadata-truncated');
  });
});

describe('prose lines clipped at collection (6.1.0)', () => {
  const long =
    `Refunds above 500 EUR require manual approval. ${'Detail clause. '.repeat(20)}`.trim();

  it('records clipped prose lines without setting the drift-facing truncated flag', () => {
    const exact = 'x'.repeat(MAX_PROSE_LINE_CHARS);
    const spaced = `${'a  '.repeat(100)}`; // 300 raw characters, 199 after whitespace collapse
    const meta = extractConfluenceStructuredMetadata(
      doc(
        paragraph(text('Short line.')),
        paragraph(text(long)),
        paragraph(text(exact)),
        paragraph(text(spaced)),
      ),
    )!;
    expect(long.length).toBeGreaterThan(MAX_PROSE_LINE_CHARS);
    expect(meta.proseLines[1]).toHaveLength(MAX_PROSE_LINE_CHARS);
    expect(meta.proseLines[1]!.endsWith('…')).toBe(true);
    expect(meta.proseLines[2]).toBe(exact);
    expect(meta.clippedProseLines).toEqual([1]);
    expect(meta.truncated).toBe(false);
    expect(extractConfluenceStructuredMetadata(doc(paragraph(text('Short.'))))).not.toHaveProperty(
      'clippedProseLines',
    );
  });

  it('keeps deterministic drift cues identical for clipped lines', () => {
    const data = pageDataFor(doc(paragraph(text(`Status: Superseded by ADR-9. ${long}`))));
    const cues = extractPageCues({
      title: 'ADR-7',
      version: 3,
      content: data.content,
      structuredMetadata: data.structuredMetadata,
    });
    const withoutMarker = extractPageCues({
      title: 'ADR-7',
      version: 3,
      content: data.content,
      structuredMetadata: { ...data.structuredMetadata!, clippedProseLines: undefined },
    });
    expect(cues).toEqual(withoutMarker);
    expect(cues.supersededStatus).toBe('superseded');
  });

  it('discloses a sent clipped line as prose-line-limit and tiers its claims needs-review', () => {
    const input = ready(
      claimSource({ data: pageDataFor(doc(heading(2, 'Decision'), paragraph(text(long)))) }),
    );
    expect(input.disclosure.truncated).toBe(true);
    expect(input.disclosure.truncationReasons).toEqual(['prose-line-limit']);
    const segment = input.segments.find((s) => s.kind === 'prose')!;
    const claim = JSON.parse(
      validReply(input, [
        {
          id: 'c1',
          subject: 'Refunds above 500 EUR',
          predicate: 'require',
          object: 'manual approval',
          constraint: null,
          kind: 'decision',
          sourceLocation: segment.id,
          evidenceExcerpt: 'Refunds above 500 EUR require manual approval.',
          confidence: 0.95,
          relations: [],
        },
      ]),
    ) as unknown;
    const validation = validateClaimOutput(JSON.stringify(claim), input);
    if (validation.state !== 'valid') throw new Error('expected valid');
    const tiered = tierClaim(validation.claims[0]!, input);
    expect(tiered.tier).toBe('needs-review');
    expect(tiered.tierReasons).toContain('input-truncated');
  });

  it('does not report prose-line-limit for clipped lines that were not sent', () => {
    const filler = 'Refund rule '.repeat(19).trim();
    const prose = Array.from({ length: 60 }, (_, index) => paragraph(text(`${index} ${filler}`)));
    const input = ready(claimSource({ data: pageDataFor(doc(...prose, paragraph(text(long)))) }));
    expect(input.disclosure.truncationReasons).toContain('prose-budget');
    expect(input.disclosure.truncationReasons).not.toContain('prose-line-limit');
  });

  it('leaves unclipped pages untruncated', () => {
    expect(ready().disclosure.truncationReasons).not.toContain('prose-line-limit');
  });
});

describe('headings and Page Properties clipped at collection', () => {
  const longHeading =
    `Decision: refunds above 500 EUR require manual approval ${'and a documented reason for every exception '.repeat(3)}`.trim();
  const longValue =
    `Refunds above 500 EUR require manual approval by a finance reviewer before any payout ${'with an audit note recorded for each case '.repeat(3)}`.trim();
  const longKey = 'Approval rule for refunds above 500 EUR in every market we serve';
  const longProse =
    `Refunds above 500 EUR require manual approval. ${'Detail clause. '.repeat(20)}`.trim();

  function claimFor(input: ReturnType<typeof ready>, segmentId: string, excerpt: string) {
    const validation = validateClaimOutput(
      validReply(input, [
        {
          id: 'c1',
          subject: 'Refunds above 500 EUR',
          predicate: 'require',
          object: 'manual approval',
          constraint: null,
          kind: 'decision',
          sourceLocation: segmentId,
          evidenceExcerpt: excerpt,
          confidence: 0.95,
          relations: [],
        },
      ]),
      input,
    );
    if (validation.state !== 'valid') throw new Error(`expected valid, got ${validation.state}`);
    return tierClaim(validation.claims[0]!, input);
  }

  it('records clipped headings and Page Properties rows without setting truncated', () => {
    expect(longHeading.length).toBeGreaterThan(MAX_SNIPPET_CHARS);
    expect(longValue.length).toBeGreaterThan(MAX_SNIPPET_CHARS);
    expect(longKey.length).toBeGreaterThan(MAX_KEY_CHARS);
    const meta = extractConfluenceStructuredMetadata(
      doc(
        heading(2, 'Decision'),
        heading(2, longHeading),
        heading(3, 'x'.repeat(MAX_SNIPPET_CHARS)),
        pageProperties([
          ['Status', 'Accepted'],
          ['Decision', longValue],
          [longKey, 'Finance reviewer'],
          ['Exact', 'y'.repeat(MAX_SNIPPET_CHARS)],
        ]),
      ),
    )!;
    expect(meta.clippedHeadings).toEqual([1]);
    expect(meta.clippedPageProperties).toEqual([1, 2]);
    expect(meta.headings[1]!.text).toHaveLength(MAX_SNIPPET_CHARS);
    expect(meta.headings[1]!.text.endsWith('…')).toBe(true);
    expect(meta.pageProperties[1]!.value).toHaveLength(MAX_SNIPPET_CHARS);
    expect(meta.pageProperties[2]!.key).toHaveLength(MAX_KEY_CHARS);
    expect(meta.truncated).toBe(false);
    const plain = extractConfluenceStructuredMetadata(adrDocument)!;
    expect(plain).not.toHaveProperty('clippedHeadings');
    expect(plain).not.toHaveProperty('clippedPageProperties');
  });

  it('discloses a sent clipped heading as heading-limit and tiers its claims needs-review', () => {
    const input = ready(
      claimSource({ data: pageDataFor(doc(heading(2, longHeading), paragraph(text('Short.')))) }),
    );
    expect(input.disclosure.truncated).toBe(true);
    expect(input.disclosure.truncationReasons).toEqual(['heading-limit']);
    const tiered = claimFor(input, 'h:1', 'refunds above 500 EUR require manual approval');
    expect(tiered.tier).toBe('needs-review');
    expect(tiered.tierReasons).toEqual(['input-truncated']);
  });

  it('discloses a sent clipped Page Properties value as property-limit and tiers its claims needs-review', () => {
    const input = ready(
      claimSource({ data: pageDataFor(doc(pageProperties([['Decision', longValue]]))) }),
    );
    expect(input.disclosure.truncationReasons).toEqual(['property-limit']);
    const tiered = claimFor(
      input,
      'prop:1',
      'Decision: Refunds above 500 EUR require manual approval',
    );
    // A confident claim from a structured source would otherwise be advisory.
    expect(tiered.tier).toBe('needs-review');
    expect(tiered.tierReasons).toEqual(['input-truncated']);
  });

  it('discloses a Page Properties key clipped at 60 characters as property-limit', () => {
    const input = ready(
      claimSource({ data: pageDataFor(doc(pageProperties([[longKey, 'Finance reviewer']]))) }),
    );
    expect(input.disclosure.truncationReasons).toEqual(['property-limit']);
  });

  it('reports each clipping reason once when paragraphs, headings and properties are all clipped', () => {
    const input = ready(
      claimSource({
        data: pageDataFor(
          doc(
            heading(2, longHeading),
            heading(2, `${longHeading} again`),
            pageProperties([
              ['Decision', longValue],
              ['Rationale', `${longValue} too`],
            ]),
            paragraph(text(longProse)),
            paragraph(text(`${longProse} more`)),
          ),
        ),
      }),
    );
    expect([...input.disclosure.truncationReasons].sort()).toEqual([
      'heading-limit',
      'property-limit',
      'prose-line-limit',
    ]);
  });

  it('does not disclose clipped structure that is not sent', () => {
    const headings = Array.from({ length: CLAIM_LIMITS.headings }, (_, index) =>
      heading(2, `Heading ${index}`),
    );
    const input = ready(
      claimSource({
        data: pageDataFor(doc(...headings, heading(2, longHeading), paragraph(text('Short.')))),
      }),
    );
    expect(input.disclosure.truncationReasons).toContain('segment-limit');
    expect(input.disclosure.truncationReasons).not.toContain('heading-limit');
  });

  it('leaves pages without clipping untruncated', () => {
    expect(ready().disclosure.truncated).toBe(false);
    expect(ready().disclosure.truncationReasons).toEqual([]);
  });

  it('keeps deterministic drift cues identical when headings and properties are clipped', () => {
    const data = pageDataFor(
      doc(
        heading(1, `Status: Superseded by ADR-9. ${longHeading}`),
        pageProperties([
          ['Status', `Superseded by ADR-9. ${longValue}`],
          ['Decision', longValue],
        ]),
        paragraph(text('Short.')),
      ),
    );
    const meta = data.structuredMetadata!;
    expect(meta.clippedHeadings).toEqual([0]);
    expect(meta.clippedPageProperties).toEqual([0, 1]);
    expect(meta.truncated).toBe(false);
    const page = { title: 'ADR-7', version: 3, content: data.content };
    const cues = extractPageCues({ ...page, structuredMetadata: meta });
    const withoutMarkers = extractPageCues({
      ...page,
      structuredMetadata: { ...meta, clippedHeadings: undefined, clippedPageProperties: undefined },
    });
    expect(cues).toEqual(withoutMarkers);
    expect(cues.supersededStatus).toBe('superseded');
  });
});
