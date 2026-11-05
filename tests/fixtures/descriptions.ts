import { collectDescriptionReferences } from '../../src/shared/context/descriptionReferences';
import type { DescriptionSource } from '../../src/shared/types/description';

export const siteUrl = 'https://contextguard-dev.atlassian.net';
export const descriptionSource: DescriptionSource = {
  type: 'jira-description',
  issueId: '101',
  issueKey: 'PAY-1',
  issueUrl: '/browse/PAY-1',
  collectedAt: '2026-11-04T17:00:00.000Z',
};
export const pageUrl = (id: string) =>
  `${siteUrl}/wiki/spaces/EXAMPLE/pages/${id}/Unverified-link-text`;
export const textLink = (href: unknown, text = 'Source-authored link text') => ({
  type: 'text',
  text,
  marks: [{ type: 'link', attrs: { href } }],
});
export const inlineCard = (url: unknown) => ({ type: 'inlineCard', attrs: { url } });
export const document = (...content: unknown[]) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content }],
});
export const referencesFor = (description: unknown, source = descriptionSource) =>
  collectDescriptionReferences({ description }, source);
