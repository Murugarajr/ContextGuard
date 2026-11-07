import { vi } from 'vitest';
import type {
  ConfluenceReader,
  ConfluenceRead,
} from '../../src/backend/collectors/confluence.client';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import { document, textLink, pageUrl, referencesFor } from './descriptions';

export const confluenceTime = '2026-11-07T12:00:00.000Z';
// Synthetic page 123 only; no real Confluence page is read by any fixture.
const references = referencesFor(document(textLink(pageUrl('123'))));
if (references.state !== 'available') throw new Error('Invalid description reference fixture');
export const reference = references.references[0]!;
export const pageData = {
  id: '123',
  title: 'Fixture page, classification unverified',
  ownerId: null,
  version: { number: 3, createdAt: confluenceTime },
  body: {
    atlas_doc_format: {
      value: JSON.stringify(
        document({ type: 'paragraph', content: [{ type: 'text', text: 'Fixture page text' }] }),
      ),
    },
  },
};
export const reply = (
  data: unknown,
  collectedAt = confluenceTime,
  link: string | null = null,
): ConfluenceRead => ({ state: 'available', data, collectedAt, link });
export function makeConfluence(): ConfluenceReader {
  return {
    read: vi
      .fn()
      .mockImplementation(async (kind) =>
        reply(kind === 'page' ? pageData : { results: [], _links: {} }),
      ),
  };
}
export function collectionFixture() {
  return new ConfluenceCollector(makeConfluence()).collect(
    reference,
    'https://contextguard-dev.atlassian.net',
    'cloud-1',
  );
}
