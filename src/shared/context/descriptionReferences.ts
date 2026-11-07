import type {
  CollectedDescriptionReferences,
  DescriptionReference,
  DescriptionReferences,
  DescriptionSource,
  ExtractionLimit,
  ScopedDescriptionReferences,
  UnsupportedLink,
} from '../types/description';

export const DESCRIPTION_LIMITS = { elements: 1000, depth: 24, links: 200 } as const;
const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

type Target = { pageId: string; url: string; origin?: string };
function target(href: unknown): Target | UnsupportedLink {
  // Do not let URL() silently repair controls, backslashes, or protocol-relative hosts.
  if (typeof href !== 'string' || !href || /[\s\\\p{Cc}]/u.test(href) || href.startsWith('//'))
    return 'unsafe-or-invalid-url';
  const relative = href.startsWith('/');
  if (!relative && !/^https:\/\//i.test(href)) return 'unsafe-or-invalid-url';
  try {
    const parsed = relative ? new URL(href, 'https://relative.invalid') : new URL(href);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password)
      return 'unsafe-or-invalid-url';
    let pageId: string | undefined;
    const modern = /^\/wiki\/spaces\/[^/]+\/pages\/([1-9]\d*)(?:\/.*)?$/.exec(parsed.pathname);
    if (modern) pageId = modern[1];
    else if (parsed.pathname === '/wiki/pages/viewpage.action') {
      const ids = parsed.searchParams.getAll('pageId');
      if (ids.length === 1 && /^[1-9]\d*$/.test(ids[0]!)) pageId = ids[0];
    }
    if (!pageId) return 'unsupported-target';
    const origin = relative ? undefined : parsed.origin;
    return { pageId, origin, url: `${origin ?? ''}/wiki/pages/viewpage.action?pageId=${pageId}` };
  } catch {
    return 'unsafe-or-invalid-url';
  }
}

/** Extract evidence only. Never resolve URLs, read target content, or infer target classification. */
export function collectDescriptionReferences(
  fields: Record<string, unknown>,
  source: DescriptionSource,
): DescriptionReferences {
  if (!Object.hasOwn(fields, 'description')) return { state: 'unavailable', reason: 'missing' };
  const root = object(fields.description);
  if (
    fields.description !== null &&
    (!root || root.type !== 'doc' || root.version !== 1 || !Array.isArray(root.content))
  ) {
    return { state: 'unavailable', reason: 'malformed' };
  }
  const result: CollectedDescriptionReferences = {
    state: 'available',
    references: [],
    source: { ...source },
    extraction: 'complete',
    limits: [],
    inspectedElements: 0,
    unsupportedLinks: 0,
    unsupportedReasons: [],
  };
  if (fields.description === null) return result;
  const limits = new Set<ExtractionLimit>();
  const unsupported = new Set<UnsupportedLink>();
  const references = new Map<string, DescriptionReference>();
  let links = 0;
  let stopped = false;
  const exclude = (reason: UnsupportedLink) => {
    result.unsupportedLinks++;
    unsupported.add(reason);
  };
  function add(href: unknown, path: string, text?: string) {
    if (links >= DESCRIPTION_LIMITS.links) {
      limits.add('link-limit');
      stopped = true;
      return;
    }
    links++;
    if (typeof href !== 'string') {
      exclude('unsafe-or-invalid-url');
      return;
    }
    const parsed = target(href);
    if (typeof parsed === 'string') {
      exclude(parsed);
      return;
    }
    const key = `${parsed.origin ?? ''}:${parsed.pageId}`;
    const occurrence = { path, href, ...(text ? { text } : {}) };
    const existing = references.get(key);
    if (existing) existing.occurrences.push(occurrence);
    else
      references.set(key, {
        ...parsed,
        relationship: 'references',
        basis: 'hyperlink-in-collected-description',
        source: { ...source },
        occurrences: [occurrence],
      });
  }
  function consume(): boolean {
    if (stopped) return false;
    if (result.inspectedElements >= DESCRIPTION_LIMITS.elements) {
      limits.add('node-limit');
      stopped = true;
      return false;
    }
    result.inspectedElements++;
    return true;
  }
  const supportedNodes = new Set([
    'doc',
    'text',
    'paragraph',
    'heading',
    'inlineCard',
    'blockquote',
    'bulletList',
    'orderedList',
    'listItem',
    'panel',
    'table',
    'tableRow',
    'tableCell',
    'tableHeader',
    'expand',
    'nestedExpand',
    'codeBlock',
    'hardBreak',
    'rule',
    'mention',
    'emoji',
    'date',
    'status',
    'media',
    'mediaSingle',
    'mediaGroup',
  ]);
  function walk(value: unknown, path: string, depth: number) {
    if (stopped) return;
    if (depth > DESCRIPTION_LIMITS.depth) {
      limits.add('depth-limit');
      return;
    }
    if (!consume()) return;
    const node = object(value);
    if (!node || typeof node.type !== 'string') {
      limits.add('malformed-fragment');
      return;
    }
    if (!supportedNodes.has(node.type)) limits.add('unsupported-node');
    if (node.type === 'text' && typeof node.text !== 'string') limits.add('malformed-fragment');
    if (node.type === 'inlineCard') {
      const attrs = object(node.attrs);
      if (attrs && typeof attrs.url === 'string' && !Object.hasOwn(attrs, 'data'))
        add(attrs.url, `${path}/attrs/url`);
      else if (attrs && Object.hasOwn(attrs, 'data') && !Object.hasOwn(attrs, 'url'))
        exclude('inline-card-data');
      else limits.add('malformed-fragment');
    }
    if (Object.hasOwn(node, 'marks')) {
      if (!Array.isArray(node.marks)) limits.add('malformed-fragment');
      else
        for (let index = 0; index < node.marks.length && !stopped; index++) {
          if (!consume()) break;
          const mark = object(node.marks[index]);
          if (!mark || typeof mark.type !== 'string') {
            limits.add('malformed-fragment');
            continue;
          }
          if (mark.type === 'link') {
            const attrs = object(mark.attrs);
            if (node.type !== 'text' || !attrs || typeof attrs.href !== 'string')
              limits.add('malformed-fragment');
            else
              add(
                attrs.href,
                `${path}/marks/${index}`,
                typeof node.text === 'string' ? node.text : undefined,
              );
          }
        }
    }
    if (Object.hasOwn(node, 'content')) {
      if (!Array.isArray(node.content)) limits.add('malformed-fragment');
      else if (depth === DESCRIPTION_LIMITS.depth && node.content.length > 0)
        limits.add('depth-limit');
      else
        for (let index = 0; index < node.content.length && !stopped; index++)
          walk(node.content[index], `${path}/content/${index}`, depth + 1);
    } else if (
      [
        'doc',
        'paragraph',
        'heading',
        'blockquote',
        'bulletList',
        'orderedList',
        'listItem',
        'panel',
        'table',
        'tableRow',
        'tableCell',
        'tableHeader',
        'expand',
        'nestedExpand',
        'codeBlock',
      ].includes(node.type)
    ) {
      // Empty paragraphs/headings are valid ADF; containers other than these need content.
      if (!['paragraph', 'heading', 'codeBlock'].includes(node.type))
        limits.add('malformed-fragment');
    }
  }
  walk(root, '', 0);
  result.references = [...references.values()];
  result.limits = [...limits];
  result.extraction = limits.size ? 'partial' : 'complete';
  result.unsupportedReasons = [...unsupported];
  return result;
}

/** Filters against the supplied origin. Backend callers must supply a trusted server origin
 * and freshly authorized Jira evidence; frontend scoping alone never authorizes collection. */
export function scopeDescriptionReferences(
  collection: DescriptionReferences,
  siteUrl: unknown,
): ScopedDescriptionReferences {
  if (collection.state !== 'available') return collection;
  if (collection.references.length === 0) return collection;
  let origin: string;
  try {
    if (typeof siteUrl !== 'string') throw new Error('Missing site');
    const site = new URL(siteUrl);
    if (
      site.protocol !== 'https:' ||
      site.username ||
      site.password ||
      site.pathname !== '/' ||
      site.search ||
      site.hash
    )
      throw new Error('Invalid site');
    origin = site.origin;
  } catch {
    return { state: 'site-unavailable', collection };
  }
  let unsupportedLinks = collection.unsupportedLinks;
  const unsupportedReasons = new Set(collection.unsupportedReasons);
  const references = new Map<string, DescriptionReference>();
  for (const reference of collection.references) {
    const parsed = target(reference.url);
    if (
      typeof parsed === 'string' ||
      parsed.pageId !== reference.pageId ||
      parsed.origin !== reference.origin
    ) {
      unsupportedLinks += reference.occurrences.length;
      unsupportedReasons.add('unsafe-or-invalid-url');
      continue;
    }
    if (reference.origin && reference.origin !== origin) {
      unsupportedLinks += reference.occurrences.length;
      unsupportedReasons.add('cross-site');
      continue;
    }
    const existing = references.get(reference.pageId);
    const url = `/wiki/pages/viewpage.action?pageId=${reference.pageId}`;
    if (existing) existing.occurrences.push(...reference.occurrences);
    else
      references.set(reference.pageId, {
        ...reference,
        url,
        origin,
        occurrences: [...reference.occurrences],
      });
  }
  return {
    ...collection,
    references: [...references.values()],
    unsupportedLinks,
    unsupportedReasons: [...unsupportedReasons],
  };
}
