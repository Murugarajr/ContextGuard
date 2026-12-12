import api, { route } from '@forge/api';
import type { DemoFailureReason } from '../../shared/types/demo';
import { AppError } from '../utils/errors';

export type DemoPermission =
  'ADMINISTER' | 'ADMINISTER_PROJECTS' | 'BROWSE_PROJECTS' | 'CREATE_ISSUES' | 'LINK_ISSUES';

export type DemoField = { id: string; name: string; required: boolean; hasDefault: boolean };
export type DemoWrite =
  { ok: true; id: string; key?: string } | { ok: false; reason: DemoFailureReason };

/** Reads needed before creating, and exactly four kinds of create. Nothing edits or deletes. */
export interface DemoClient {
  permissions(projectId: string): Promise<ReadonlySet<DemoPermission>>;
  issueTypes(projectId: string): Promise<{ id: string; name: string; hierarchyLevel?: number }[]>;
  fields(projectId: string, issueTypeId: string): Promise<DemoField[]>;
  linkTypes(): Promise<{ id: string; name: string; inward: string }[]>;
  spaces(): Promise<{ spaces: { id: string; name: string }[]; more: boolean } | undefined>;
  createPage(input: { spaceId: string; title: string; body: unknown }): Promise<DemoWrite>;
  createRelease(input: {
    projectId: string;
    name: string;
    description: string;
  }): Promise<DemoWrite>;
  createIssue(fields: Record<string, unknown>): Promise<DemoWrite>;
  createLink(input: {
    typeId: string;
    blockingIssueId: string;
    blockedIssueId: string;
  }): Promise<DemoWrite>;
}

type Response = { ok: boolean; status: number; json(): Promise<unknown> };
const HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' };
export const NEEDS_AUTHENTICATION = 'NEEDS_AUTHENTICATION_ERR';
export const needsConsent = (error: unknown): boolean =>
  error instanceof Error && error.name === NEEDS_AUTHENTICATION;

const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.map(object) : [];
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const id = (value: unknown): string =>
  typeof value === 'number'
    ? String(value)
    : /^[1-9]\d{0,19}$/.test(text(value))
      ? text(value)
      : '';

async function read(request: Promise<Response>): Promise<Record<string, unknown>> {
  const response = await request;
  if (response.ok) return object(await response.json());
  if (response.status === 401 || response.status === 403)
    throw new AppError('PERMISSION_DENIED', 'You do not have permission to check this project.');
  if (response.status === 404)
    throw new AppError('NOT_FOUND', 'This project is unavailable, or you do not have access.');
  if (response.status === 429)
    throw new AppError('RATE_LIMITED', 'Jira is receiving too many requests. Wait, then retry.');
  throw new AppError('UPSTREAM_ERROR', 'Jira could not check this project. Try again.');
}

/** One attempt only. After a lost or 5xx answer the item may exist, so callers must not repeat it. */
async function create(send: () => Promise<Response>, needsId = true): Promise<DemoWrite> {
  try {
    const response = await send();
    if (!response.ok) {
      if ([401, 403, 404].includes(response.status)) return { ok: false, reason: 'denied' };
      if (response.status === 429) return { ok: false, reason: 'rate-limited' };
      // Only a 400 or 409 is a clear refusal that created nothing.
      return { ok: false, reason: [400, 409].includes(response.status) ? 'rejected' : 'uncertain' };
    }
    if (!needsId) return { ok: true, id: '' };
    const body = object(await response.json());
    const created = id(body.id);
    const key = text(body.key);
    return created
      ? { ok: true, id: created, ...(key ? { key } : {}) }
      : { ok: false, reason: 'uncertain' };
  } catch (error) {
    // Forge shows its consent prompt only when this error is left uncaught.
    if (needsConsent(error)) throw error;
    return { ok: false, reason: 'uncertain' };
  }
}

const post = (body: unknown) => ({ method: 'POST', headers: HEADERS, body: JSON.stringify(body) });

/** Every call runs as the signed-in user; never elevate to asApp(). */
export const demoClient: DemoClient = {
  permissions: async (projectId) => {
    const body = await read(
      api
        .asUser()
        .requestJira(
          route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=ADMINISTER,ADMINISTER_PROJECTS,BROWSE_PROJECTS,CREATE_ISSUES,LINK_ISSUES`,
        ),
    );
    return new Set(
      Object.entries(object(body.permissions))
        .filter(([, value]) => object(value).havePermission === true)
        .map(([key]) => key as DemoPermission),
    );
  },
  issueTypes: async (projectId) => {
    const body = await read(
      api
        .asUser()
        .requestJira(route`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=50`),
    );
    return list(body.issueTypes ?? body.values).map((item) => ({
      id: id(item.id),
      name: text(item.name),
      ...(typeof item.hierarchyLevel === 'number' ? { hierarchyLevel: item.hierarchyLevel } : {}),
    }));
  },
  fields: async (projectId, issueTypeId) => {
    const body = await read(
      api
        .asUser()
        .requestJira(
          route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${issueTypeId}?maxResults=200`,
        ),
    );
    return list(body.fields ?? body.values).map((item) => ({
      id: text(item.fieldId) || text(item.key),
      name: text(item.name),
      required: item.required === true,
      hasDefault: item.hasDefaultValue === true,
    }));
  },
  linkTypes: async () => {
    const body = await read(api.asUser().requestJira(route`/rest/api/3/issueLinkType`));
    return list(body.issueLinkTypes).map((item) => ({
      id: id(item.id),
      name: text(item.name),
      inward: text(item.inward),
    }));
  },
  spaces: async () => {
    try {
      const response = await api
        .asUser()
        .requestConfluence(route`/wiki/api/v2/spaces?limit=250&status=current`, {
          headers: { Accept: 'application/json' },
        });
      if (!response.ok) return undefined;
      const body = object(await response.json());
      return {
        spaces: list(body.results)
          .map((item) => ({ id: id(item.id), name: text(item.name) }))
          .filter((item) => item.id && item.name)
          .sort((a, b) => a.name.localeCompare(b.name)),
        more: text(object(body._links).next) !== '',
      };
    } catch (error) {
      if (needsConsent(error)) throw error;
      return undefined;
    }
  },
  createPage: ({ spaceId, title, body }) =>
    create(() =>
      api.asUser().requestConfluence(
        route`/wiki/api/v2/pages`,
        post({
          spaceId,
          status: 'current',
          title,
          body: { representation: 'atlas_doc_format', value: JSON.stringify(body) },
        }),
      ),
    ),
  createRelease: ({ projectId, name, description }) =>
    create(() =>
      api
        .asUser()
        .requestJira(
          route`/rest/api/3/version`,
          post({ projectId: Number(projectId), name, description }),
        ),
    ),
  createIssue: (fields) =>
    create(() => api.asUser().requestJira(route`/rest/api/3/issue`, post({ fields }))),
  // In Jira's link API the inward issue is the one that blocks; confirmed live on 2026-12-12.
  createLink: ({ typeId, blockingIssueId, blockedIssueId }) =>
    create(
      () =>
        api.asUser().requestJira(
          route`/rest/api/3/issueLink`,
          post({
            type: { id: typeId },
            inwardIssue: { id: blockingIssueId },
            outwardIssue: { id: blockedIssueId },
          }),
        ),
      false,
    ),
};
