import api, { getAppContext, route } from '@forge/api';
import type { ConfluenceFailure } from '../../shared/types/confluence';
import { CONFLUENCE_LIMITS } from '../../shared/types/confluence';
import { numericId, cursor as validateCursor } from '../utils/validation';

export type ConfluenceEndpoint = 'page' | 'labels' | 'versions';
export type ConfluenceRead =
  | ConfluenceFailure
  | {
      state: 'available';
      data: unknown;
      collectedAt: string;
      link: string | null;
    };
export interface ConfluenceReader {
  read(endpoint: ConfluenceEndpoint, pageId: string, cursor?: string): Promise<ConfluenceRead>;
}
export type ConnectionState = 'connected' | 'not-connected' | 'unknown';

/** Runtime metadata only; no connection probe, consent request or API call. */
export function confluenceConnection(cloudId: unknown): ConnectionState {
  if (typeof cloudId !== 'string' || !cloudId) return 'unknown';
  try {
    const contexts = getAppContext().installation?.contexts;
    if (!contexts?.length) return 'unknown';
    const parsed = contexts.map((item) =>
      /^ari:cloud:(jira|confluence)::site\/([^/]+)$/.exec(item.toString()),
    );
    if (parsed.some((item) => item?.[1] === 'confluence' && item[2] === cloudId))
      return 'connected';
    if (parsed.every(Boolean) && parsed.some((item) => item?.[1] === 'jira' && item[2] === cloudId))
      return 'not-connected';
  } catch {
    /* An absent/older runtime field is unknown, not proof of no connection. */
  }
  return 'unknown';
}

const failure = (
  state: ConfluenceFailure['state'],
  reason: ConfluenceFailure['reason'],
): ConfluenceFailure => ({ state, reason, attemptedAt: new Date().toISOString() });

function pageStatus(data: unknown): string | undefined {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return undefined;
  const status = (data as { status?: unknown }).status;
  return typeof status === 'string' ? status : undefined;
}

/** Fixed routes and invoking-user credentials only. Never fetch a supplied hyperlink. */
export const confluenceReader: ConfluenceReader = {
  async read(endpoint, id, cursor) {
    numericId(id);
    validateCursor(cursor);
    const path =
      endpoint === 'page'
        ? route`/wiki/api/v2/pages/${id}?body-format=atlas_doc_format&include-labels=true&include-version=true`
        : endpoint === 'labels'
          ? cursor === undefined
            ? route`/wiki/api/v2/pages/${id}/labels?limit=${CONFLUENCE_LIMITS.labelsPerPage}`
            : route`/wiki/api/v2/pages/${id}/labels?limit=${CONFLUENCE_LIMITS.labelsPerPage}&cursor=${cursor}`
          : cursor === undefined
            ? route`/wiki/api/v2/pages/${id}/versions?limit=${CONFLUENCE_LIMITS.versionsPerPage}`
            : route`/wiki/api/v2/pages/${id}/versions?limit=${CONFLUENCE_LIMITS.versionsPerPage}&cursor=${cursor}`;
    try {
      const response = await api.asUser().requestConfluence(path, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
      });
      if (!response.ok) {
        if (response.status === 401) return failure('unavailable', 'authentication-required');
        if (response.status === 403) return failure('denied', 'access-denied');
        if (response.status === 404) return failure('unavailable', 'not-found-or-inaccessible');
        return failure('failed', response.status === 429 ? 'rate-limited' : 'upstream-error');
      }
      const text = await response.text();
      // Forge materializes the response before this check; this is a parse/normalization bound.
      if (text.length > 1000000) return failure('failed', 'response-limit');
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        return failure('failed', 'malformed');
      }
      if (endpoint === 'page') {
        // Confluence answers 200 for trashed, draft, archived and historical pages. Only a
        // `current` page is evidence; anything else is unavailable, before any normalisation,
        // drift rule or model call sees its content. A missing status is malformed.
        const status = pageStatus(data);
        if (status === undefined) return failure('failed', 'malformed');
        if (status !== 'current') return failure('unavailable', 'not-current');
      }
      return {
        state: 'available',
        data,
        collectedAt: new Date().toISOString(),
        link: response.headers.get('link'),
      };
    } catch (error) {
      if (error instanceof Error && error.name === 'NEEDS_AUTHENTICATION_ERR')
        return failure('unavailable', 'authentication-required');
      if (error instanceof Error && error.name === 'REQUEST_EGRESS_ALLOWLIST_ERR')
        return failure('unavailable', 'request-not-allowed');
      return failure('failed', 'upstream-error');
    }
  },
};
