import { describe, expect, it } from 'vitest';
import {
  collectDescriptionReferences,
  DESCRIPTION_LIMITS,
  scopeDescriptionReferences,
} from '../../src/shared/context/descriptionReferences';
import {
  descriptionSource,
  document,
  inlineCard,
  pageUrl,
  referencesFor,
  siteUrl,
  textLink,
} from '../fixtures/descriptions';

const scoped = (description: unknown) =>
  scopeDescriptionReferences(referencesFor(description), siteUrl);

describe('description collection and reference extraction', () => {
  it('records only observed references, preserving both source locations and collection provenance', () => {
    const result = scoped(
      document(
        textLink(pageUrl('123'), 'Approved decision: implements requirements'),
        inlineCard('/wiki/pages/viewpage.action?pageId=123#part'),
      ),
    );
    expect(result.state).toBe('available');
    if (result.state !== 'available') throw new Error('Expected collection');
    expect(result.extraction).toBe('complete');
    expect(result.references).toHaveLength(1);
    expect(result.references[0]).toEqual({
      pageId: '123',
      origin: siteUrl,
      url: '/wiki/pages/viewpage.action?pageId=123',
      relationship: 'references',
      basis: 'hyperlink-in-collected-description',
      source: descriptionSource,
      occurrences: [
        {
          path: '/content/0/content/0/marks/0',
          href: pageUrl('123'),
          text: 'Approved decision: implements requirements',
        },
        {
          path: '/content/0/content/1/attrs/url',
          href: '/wiki/pages/viewpage.action?pageId=123#part',
        },
      ],
    });
    expect(result.references[0]).not.toHaveProperty('classification');
    expect(result.references[0]).not.toHaveProperty('approval');
  });

  it.each([
    null,
    { type: 'doc', version: 1, content: [] },
    document(),
    document({ type: 'text', text: 'Plain description' }),
  ])('preserves successfully collected descriptions with no supported links: %j', (description) => {
    expect(scoped(description)).toMatchObject({
      state: 'available',
      extraction: 'complete',
      references: [],
      unsupportedLinks: 0,
    });
  });
  it('distinguishes absent description from explicit null and a present undefined value', () => {
    expect(collectDescriptionReferences({}, descriptionSource)).toEqual({
      state: 'unavailable',
      reason: 'missing',
    });
    expect(referencesFor(undefined)).toEqual({ state: 'unavailable', reason: 'malformed' });
    expect(referencesFor(null)).toMatchObject({ state: 'available', references: [] });
  });
  it.each([
    'text',
    [],
    {},
    false,
    { type: 'doc', version: 2, content: [] },
    { type: 'doc', version: 1, content: null },
  ])('marks malformed description evidence %j unavailable', (description) => {
    expect(scoped(description)).toEqual({ state: 'unavailable', reason: 'malformed' });
  });

  it.each([
    '/wiki/spaces/SPACE/pages/123',
    '/wiki/spaces/SPACE/pages/123/A%20title?ignored=true#section',
    '/wiki/pages/viewpage.action?pageId=123',
    `${siteUrl}/wiki/pages/viewpage.action?pageId=123`,
    'https://CONTEXTGUARD-DEV.atlassian.net:443/wiki/spaces/S/pages/123/title',
  ])('supports only validated page targets, including %s', (href) => {
    expect(scoped(document(textLink(href)))).toMatchObject({
      state: 'available',
      references: [{ pageId: '123', url: '/wiki/pages/viewpage.action?pageId=123' }],
    });
  });

  it.each([
    'javascript:alert(1)',
    'data:text/html,hello',
    'http://contextguard-dev.atlassian.net/wiki/spaces/S/pages/123',
    'https:contextguard-dev.atlassian.net/wiki/spaces/S/pages/123',
    '//contextguard-dev.atlassian.net/wiki/spaces/S/pages/123',
    'https://user:password@contextguard-dev.atlassian.net/wiki/spaces/S/pages/123',
    'https://contextguard-dev.atlassian.net.evil.example/wiki/spaces/S/pages/123',
    'https://other.atlassian.net/wiki/spaces/S/pages/123',
    'https://contextguard-dev.atlassian.net:444/wiki/spaces/S/pages/123',
    '/wiki/spaces/S/pages/0',
    '/wiki/spaces/S/pages/-1',
    '/wiki/spaces/S/pages/1x',
    '/wiki/pages/viewpage.action?pageId=123&pageId=456',
    '/wiki/pages/viewpage.action?pageId=123%20',
    '/wiki/spaces/S/blog/123',
    '/wiki/x/short',
    '/wiki/external/abc',
    'https://example.com',
    '/browse/PAY-1',
    '/wiki/spaces/S/pages/123\\evil',
    '\n/wiki/spaces/S/pages/123',
    '/wiki/spaces/S/pages/123\u0000',
    'not a URL',
  ])('excludes unsupported or unsafe target %s without making collection fail', (href) => {
    expect(scoped(document(textLink(href)))).toMatchObject({
      state: 'available',
      extraction: 'complete',
      references: [],
      unsupportedLinks: 1,
    });
  });

  it('excludes embedded inline card data without treating description collection as failed', () => {
    expect(
      scoped(document({ type: 'inlineCard', attrs: { data: { url: pageUrl('123') } } })),
    ).toMatchObject({
      state: 'available',
      extraction: 'complete',
      references: [],
      unsupportedLinks: 1,
      unsupportedReasons: ['inline-card-data'],
    });
  });

  it('retains known links and marks partial extraction for malformed fragments and unknown nodes', () => {
    const value = {
      type: 'doc',
      version: 1,
      content: [
        null,
        { type: 'newUnsupportedNode' },
        {
          type: 'paragraph',
          content: [textLink(pageUrl('123')), { type: 'text', text: 'bad', marks: false }],
        },
      ],
    };
    expect(scoped(value)).toMatchObject({
      state: 'available',
      extraction: 'partial',
      references: [{ pageId: '123' }],
      limits: ['malformed-fragment', 'unsupported-node'],
    });
  });
  it.each([
    { type: 'text', text: 'Invalid mark', marks: [{ type: 'link', attrs: {} }] },
    { type: 'inlineCard', attrs: { url: 123 } },
    { type: 'inlineCard', attrs: { url: pageUrl('123'), data: {} } },
  ])(
    'distinguishes malformed hyperlink evidence %j from a successful empty extraction',
    (fragment) => {
      expect(scoped(document(fragment))).toMatchObject({
        state: 'available',
        extraction: 'partial',
        references: [],
        limits: ['malformed-fragment'],
      });
    },
  );
  it('defensively rejects a modified unsafe or mismatched candidate before navigation', () => {
    const collection = referencesFor(document(textLink(pageUrl('123'))));
    if (collection.state !== 'available') throw new Error('Expected collection');
    for (const changes of [
      { url: 'javascript:alert(1)' },
      { pageId: '456' },
      { origin: 'https://other.atlassian.net' },
    ]) {
      const modified = {
        ...collection,
        references: [{ ...collection.references[0]!, ...changes }],
      };
      expect(scopeDescriptionReferences(modified, siteUrl)).toMatchObject({
        state: 'available',
        references: [],
        unsupportedLinks: 1,
      });
    }
  });
  it('does not present uninspected content as a complete empty result', () => {
    let nested: unknown = { type: 'paragraph', content: [textLink(pageUrl('123'))] };
    for (let depth = 0; depth < DESCRIPTION_LIMITS.depth + 2; depth++)
      nested = { type: 'blockquote', content: [nested] };
    expect(scoped({ type: 'doc', version: 1, content: [nested] })).toMatchObject({
      state: 'available',
      extraction: 'partial',
      references: [],
      limits: ['depth-limit'],
    });
  });
  it('bounds document elements and link occurrences independently', () => {
    const elements = Array.from({ length: DESCRIPTION_LIMITS.elements + 1 }, () => ({
      type: 'text',
      text: 'plain',
    }));
    expect(scoped(document(...elements))).toMatchObject({
      state: 'available',
      extraction: 'partial',
      inspectedElements: DESCRIPTION_LIMITS.elements,
      limits: ['node-limit'],
    });
    const links = Array.from({ length: DESCRIPTION_LIMITS.links + 1 }, (_, i) =>
      textLink(pageUrl(String(i + 1))),
    );
    const result = scoped(document(...links));
    expect(result).toMatchObject({
      state: 'available',
      extraction: 'partial',
      limits: ['link-limit'],
    });
    if (result.state !== 'available') throw new Error('Expected partial collection');
    expect(result.references).toHaveLength(DESCRIPTION_LIMITS.links);
  });

  it('deduplicates canonical variants within an issue but preserves provenance across issues', () => {
    const first = scoped(
      document(
        textLink(pageUrl('123')),
        inlineCard(`${siteUrl}/wiki/pages/viewpage.action?pageId=123#section`),
      ),
    );
    const source2 = {
      ...descriptionSource,
      issueId: '102',
      issueKey: 'PAY-2',
      issueUrl: '/browse/PAY-2',
    };
    const second = scopeDescriptionReferences(
      referencesFor(document(textLink(pageUrl('123'))), source2),
      siteUrl,
    );
    expect(first).toMatchObject({
      state: 'available',
      references: [{ source: { issueKey: 'PAY-1' }, occurrences: [{}, {}] }],
    });
    expect(second).toMatchObject({
      state: 'available',
      references: [{ source: { issueKey: 'PAY-2' }, occurrences: [{}] }],
    });
  });

  it.each([
    undefined,
    '',
    'http://contextguard-dev.atlassian.net',
    'https://user@contextguard-dev.atlassian.net',
    `${siteUrl}/wrong/path`,
  ])('preserves collection but disables scoped navigation for invalid site context %s', (site) => {
    const collection = referencesFor(document(textLink(pageUrl('123'))));
    expect(scopeDescriptionReferences(collection, site)).toMatchObject({
      state: 'site-unavailable',
      collection: { state: 'available', references: [{ pageId: '123' }] },
    });
  });
  it('does not mutate collected evidence while scoping, merging duplicate relative/absolute links or excluding other sites', () => {
    const collection = referencesFor(
      document(
        textLink(pageUrl('123')),
        inlineCard('/wiki/pages/viewpage.action?pageId=123'),
        inlineCard('https://other.atlassian.net/wiki/spaces/S/pages/123'),
      ),
    );
    const before = structuredClone(collection);
    const first = scopeDescriptionReferences(collection, siteUrl);
    const second = scopeDescriptionReferences(collection, siteUrl);
    expect(collection).toEqual(before);
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      state: 'available',
      unsupportedLinks: 1,
      unsupportedReasons: ['cross-site'],
      references: [{ pageId: '123', occurrences: [{}, {}] }],
    });
  });
});
