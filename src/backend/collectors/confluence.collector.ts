import { extractJiraText } from '../../shared/context/adfText';
import { extractConfluenceStructuredMetadata } from '../../shared/context/adfMetadata';
import { parseVersionStatusCue } from '../../shared/drift/pageCues';
import {
  CONFLUENCE_LIMITS,
  RELEASE_CONFLUENCE_PAGE_CAP,
  type AggregatedConfluencePageState,
  type ConfluenceCollection,
  type ConfluenceFailure,
  type ConfluenceList,
  type ConfluencePageData,
  type ConfluenceReferenceCandidate,
  type ConfluenceVersion,
  type PageProvenance,
  type ReleaseConfluenceResult,
} from '../../shared/types/confluence';
import type { DescriptionReference } from '../../shared/types/description';
import type { ContextField } from '../../shared/types/release';
import type { ConfluenceReader, ConnectionState, ConfluenceRead } from './confluence.client';

const object = (v: unknown): Record<string, unknown> | undefined =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : undefined;
const textField = (v: unknown): ContextField<string> =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= 2000
    ? { state: 'available', value: v }
    : { state: 'unavailable', reason: v === undefined ? 'missing' : 'malformed' };
const numberField = (v: unknown): ContextField<number> =>
  Number.isSafeInteger(v) && (v as number) > 0
    ? { state: 'available', value: v as number }
    : { state: 'unavailable', reason: v === undefined ? 'missing' : 'malformed' };
function dateField(v: unknown): ContextField<string> {
  if (
    typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}T/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(`${v.slice(0, 10)}T00:00:00Z`).toISOString().slice(0, 10) === v.slice(0, 10)
  )
    return { state: 'available', value: v };
  return { state: 'unavailable', reason: v === undefined ? 'missing' : 'malformed' };
}
const failed = (reason: ConfluenceFailure['reason'], at: string): ConfluenceFailure => ({
  state: 'unavailable',
  reason,
  attemptedAt: at,
});

export function unavailableConfluence(
  pageId: string,
  reason: 'site-unavailable' | 'site-lookup-failed' | 'not-connected',
): ConfluenceCollection {
  const attemptedAt = new Date().toISOString();
  return {
    pageId,
    url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
    reference: null,
    attemptedAt,
    page: failed(reason, attemptedAt),
    labels: { state: 'not-requested' },
    versions: { state: 'not-requested' },
  };
}

/** Extract only the cursor from validated metadata links, then reconstruct a fixed route. */
export function metadataCursor(
  href: string,
  origin: string,
  id: string,
  kind: 'labels' | 'versions',
): string | undefined {
  if (!href || /[\s\\\p{Cc}]/u.test(href) || href.startsWith('//')) return undefined;
  try {
    const url = new URL(href, origin);
    const limit =
      kind === 'labels' ? CONFLUENCE_LIMITS.labelsPerPage : CONFLUENCE_LIMITS.versionsPerPage;
    const token = url.searchParams.getAll('cursor');
    const limits = url.searchParams.getAll('limit');
    if (
      url.origin !== origin ||
      url.username ||
      url.password ||
      url.hash ||
      ![`/wiki/api/v2/pages/${id}/${kind}`, `/api/v2/pages/${id}/${kind}`].includes(url.pathname) ||
      [...url.searchParams.keys()].some((key) => !['cursor', 'limit'].includes(key)) ||
      token.length !== 1 ||
      !token[0] ||
      token[0].length > 4096 ||
      /[\p{Cc}]/u.test(token[0]) ||
      limits.length > 1 ||
      (limits.length === 1 &&
        (!/^\d+$/.test(limits[0]!) || Number(limits[0]) < 1 || Number(limits[0]) > limit))
    )
      return undefined;
    return token[0];
  } catch {
    return undefined;
  }
}

function nextLink(
  raw: Record<string, unknown>,
  response: Extract<ConfluenceRead, { state: 'available' }>,
) {
  const links = object(raw._links);
  const header = response.link;
  const relations =
    header && header.length <= 8192
      ? [...header.matchAll(/<([^>]+)>\s*;\s*rel\s*=\s*(?:"([^"]+)"|([^,\s;"]+))/gi)]
      : [];
  const nextRelations = relations.filter((match) =>
    (match[2] ?? match[3] ?? '').toLowerCase().split(/\s+/).includes('next'),
  );
  const nextHeader = nextRelations[0]?.[1];
  if (
    (raw._links !== undefined && !links) ||
    (links?.next !== undefined && typeof links.next !== 'string') ||
    links?.next === '' ||
    (header && (header.length > 8192 || relations.length === 0 || nextRelations.length > 1)) ||
    (header && /\brel\s*=\s*"?next(?:\s|[";,]|$)/i.test(header) && !nextHeader) ||
    (nextHeader && links?.next && nextHeader !== links.next)
  )
    return { known: false, invalid: true };
  const next = nextHeader ?? links?.next;
  return {
    known: !!links || relations.length > 0,
    href: typeof next === 'string' && next ? next : undefined,
  };
}

export class ConfluenceCollector {
  constructor(
    private readonly reader: ConfluenceReader,
    private readonly connection: (cloudId: unknown) => ConnectionState = () => 'unknown',
  ) {}

  private async read(
    kind: 'page' | 'labels' | 'versions',
    id: string,
    cursor?: string,
  ): Promise<ConfluenceRead> {
    try {
      return await this.reader.read(kind, id, cursor);
    } catch {
      return { state: 'failed', reason: 'upstream-error', attemptedAt: new Date().toISOString() };
    }
  }

  async collect(
    reference: DescriptionReference,
    origin: string,
    cloudId: unknown,
  ): Promise<ConfluenceCollection> {
    const id = reference.pageId;
    const base = unavailableConfluence(id, 'not-connected');
    base.reference = reference;
    if (this.connection(cloudId) === 'not-connected') return base;
    const response = await this.read('page', id);
    if (response.state !== 'available') return { ...base, page: response };
    const raw = object(response.data);
    if (!raw || raw.id !== id) return { ...base, page: failed('malformed', response.collectedAt) };
    const version = object(raw.version);
    const adf = object(object(raw.body)?.atlas_doc_format);
    let document: unknown = adf?.value;
    let content: ConfluencePageData['content'];
    if (typeof document === 'string' && document.length > CONFLUENCE_LIMITS.adfJsonCharacters)
      content = { state: 'unavailable', reason: 'limit' };
    else {
      if (typeof document === 'string') {
        try {
          document = JSON.parse(document);
        } catch {
          document = false;
        }
      }
      // Unlike Jira's description, Confluence null is not evidence of an empty document.
      content =
        document === null
          ? { state: 'unavailable', reason: 'malformed' }
          : extractJiraText(document, document !== undefined);
    }
    const structuredMetadata =
      document !== undefined && document !== null && document !== false
        ? extractConfluenceStructuredMetadata(document)
        : undefined;
    const evidence = (
      endpoint: PageProvenance['endpoint'],
      collectedAt: string,
    ): PageProvenance => ({
      source: 'confluence',
      pageId: id,
      url: base.url,
      endpoint,
      collectedAt,
    });
    const page: ConfluenceCollection['page'] = {
      state: 'available',
      evidence: evidence('page', response.collectedAt),
      data: {
        title: textField(raw.title),
        version: numberField(version?.number),
        modifiedAt: dateField(version?.createdAt),
        ownerId:
          raw.ownerId === null ? { state: 'available', value: null } : textField(raw.ownerId),
        content,
        classification: 'unverified',
        ...(structuredMetadata ? { structuredMetadata } : {}),
      },
    };
    const labels = await this.list(
      'labels',
      id,
      origin,
      (value) => {
        const name = textField(object(value)?.name);
        return name.state === 'available' ? name.value : undefined;
      },
      (item) => item,
      evidence,
    );
    const versions = await this.list<ConfluenceVersion>(
      'versions',
      id,
      origin,
      (value) => {
        const entry = object(value),
          number = numberField(entry?.number);
        if (number.state !== 'available') return undefined;
        const versionCue = parseVersionStatusCue(entry?.message);
        return {
          number: number.value,
          createdAt: dateField(entry?.createdAt),
          ...(versionCue
            ? { statusCue: versionCue.status, statusCueText: versionCue.matchedText }
            : {}),
        };
      },
      (item) => String(item.number),
      evidence,
    );
    return { ...base, page, labels, versions };
  }

  /** Collect at most `RELEASE_CONFLUENCE_PAGE_CAP` unique referenced Confluence pages for a release. */
  async collectForRelease(
    candidates: readonly ConfluenceReferenceCandidate[],
    origin: string,
    cloudId: unknown,
    jiraMeta: { jiraHasMore: boolean; jiraDescriptionsPartial: boolean },
    cap: number = RELEASE_CONFLUENCE_PAGE_CAP,
  ): Promise<ReleaseConfluenceResult> {
    const safeCap = Math.max(0, Math.floor(cap));
    const attemptedAt = new Date().toISOString();
    const cappedCount = Math.max(0, candidates.length - safeCap);

    if (this.connection(cloudId) === 'not-connected') {
      return {
        state: 'not-connected',
        attemptedAt,
        totalReferences: candidates.length,
        cappedCount,
        pageStates: candidates.map((candidate) => ({
          state: 'not-collected',
          pageId: candidate.pageId,
          url: candidate.url,
          referencedBy: candidate.referencedBy,
          reason: 'not-connected',
        })),
        jiraHasMore: jiraMeta.jiraHasMore,
        jiraDescriptionsPartial: jiraMeta.jiraDescriptionsPartial,
      };
    }

    const toFetch = candidates.slice(0, safeCap);
    const beyondCap = candidates.slice(safeCap);
    const pageStates: AggregatedConfluencePageState[] = [];
    let fetchedCount = 0;

    for (let index = 0; index < toFetch.length; index++) {
      const candidate = toFetch[index]!;
      const result = await this.collect(candidate.reference, origin, cloudId);
      fetchedCount++;

      if (result.page.state === 'available') {
        pageStates.push({
          state: 'collected',
          pageId: candidate.pageId,
          url: result.url,
          referencedBy: candidate.referencedBy,
          collectedAt: result.page.evidence.collectedAt,
          data: result.page.data,
          labels: result.labels,
          versions: result.versions,
        });
        continue;
      }

      pageStates.push({
        state: result.page.state,
        pageId: candidate.pageId,
        url: result.url,
        referencedBy: candidate.referencedBy,
        reason: result.page.reason,
        attemptedAt: result.page.attemptedAt,
      });

      const stopReason = result.page.reason;
      if (
        stopReason === 'not-connected' ||
        stopReason === 'authentication-required' ||
        stopReason === 'rate-limited'
      ) {
        for (const skipped of toFetch.slice(index + 1)) {
          pageStates.push({
            state: 'not-collected',
            pageId: skipped.pageId,
            url: skipped.url,
            referencedBy: skipped.referencedBy,
            reason: stopReason,
          });
        }
        break;
      }
    }

    for (const skipped of beyondCap) {
      pageStates.push({
        state: 'not-collected',
        pageId: skipped.pageId,
        url: skipped.url,
        referencedBy: skipped.referencedBy,
        reason: 'limit-reached',
      });
    }

    return {
      state: 'completed',
      collectedAt: new Date().toISOString(),
      totalReferences: candidates.length,
      fetchedCount,
      cappedCount,
      pageStates,
      jiraHasMore: jiraMeta.jiraHasMore,
      jiraDescriptionsPartial: jiraMeta.jiraDescriptionsPartial,
    };
  }

  private async list<T>(
    kind: 'labels' | 'versions',
    id: string,
    origin: string,
    normalize: (raw: unknown) => T | undefined,
    key: (value: T) => string,
    provenance: (endpoint: PageProvenance['endpoint'], time: string) => PageProvenance,
  ): Promise<ConfluenceList<T>> {
    const items = new Map<string, T>(),
      reasons = new Set<string>(),
      seen = new Set<string>();
    const evidence: PageProvenance[] = [];
    let cursor: string | undefined,
      hasMore: boolean | null = null;
    let continuationFailure: ConfluenceFailure | undefined;
    const limit =
      kind === 'labels' ? CONFLUENCE_LIMITS.labelsPerPage : CONFLUENCE_LIMITS.versionsPerPage;
    for (let page = 0; page < CONFLUENCE_LIMITS.metadataPages; page++) {
      const response = await this.read(kind, id, cursor);
      const raw = response.state === 'available' ? object(response.data) : undefined;
      const failure =
        response.state !== 'available'
          ? response
          : !raw || !Array.isArray(raw.results)
            ? failed(
                raw && raw.results === undefined ? 'missing' : 'malformed',
                response.collectedAt,
              )
            : undefined;
      if (failure) {
        if (evidence.length === 0) return failure;
        continuationFailure = failure;
        reasons.add('continuation-failed');
        break;
      }
      if (response.state !== 'available' || !raw || !Array.isArray(raw.results)) break;
      evidence.push(provenance(kind, response.collectedAt));
      if (raw.results.length > limit) reasons.add('item-limit');
      for (const value of raw.results.slice(0, limit)) {
        const item = normalize(value);
        if (item === undefined) reasons.add('malformed-item');
        else {
          if (items.has(key(item))) reasons.add('duplicate-entry');
          items.set(key(item), item);
        }
      }
      const next = nextLink(raw, response);
      if (!next.known) {
        hasMore = null;
        reasons.add(next.invalid ? 'invalid-pagination' : 'pagination-unavailable');
        break;
      }
      hasMore = next.href !== undefined;
      if (!next.href) break;
      const token = metadataCursor(next.href, origin, id, kind);
      if (!token) {
        reasons.add('invalid-pagination');
        break;
      }
      if (seen.has(token)) {
        reasons.add('cursor-cycle');
        break;
      }
      seen.add(token);
      cursor = token;
      if (page + 1 === CONFLUENCE_LIMITS.metadataPages) reasons.add('page-limit');
    }
    return {
      state: reasons.size || hasMore !== false ? 'partial' : 'available',
      items: [...items.values()],
      evidence,
      coverage: {
        pagesRetrieved: evidence.length,
        hasMore,
        scope: kind === 'labels' ? 'visible-page-labels' : 'visible-page-versions',
      },
      reasons: [...reasons],
      ...(continuationFailure ? { continuationFailure } : {}),
    };
  }
}
