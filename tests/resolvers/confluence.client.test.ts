import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAppContext } from '@forge/api';
import {
  confluenceConnection,
  confluenceReader,
} from '../../src/backend/collectors/confluence.client';
import { ConfluenceCollector } from '../../src/backend/collectors/confluence.collector';
import {
  assembleReleaseContext,
  toConfluenceSourceResult,
} from '../../src/shared/context/releaseContext';
import { evaluateDecisionDrift } from '../../src/shared/drift/decisionDrift';
import type { ReleaseIssue } from '../../src/shared/types/release';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';
import { document, pageUrl, referencesFor, textLink } from '../fixtures/descriptions';

const { request, asUser, asApp } = vi.hoisted(() => {
  const request = vi.fn();
  return { request, asUser: vi.fn(() => ({ requestConfluence: request })), asApp: vi.fn() };
});
vi.mock('@forge/api', () => ({
  default: { asUser, asApp },
  getAppContext: vi.fn(),
  route: (parts: TemplateStringsArray, ...values: unknown[]) =>
    parts.reduce(
      (s, p, i) => s + p + (i < values.length ? encodeURIComponent(String(values[i])) : ''),
      '',
    ),
}));
const response = (status = 200, body = '{}') => ({
  ok: status === 200,
  status,
  text: vi.fn().mockResolvedValue(body),
  headers: { get: vi.fn().mockReturnValue(null) },
});
beforeEach(() => {
  vi.clearAllMocks();
  request.mockReset();
  vi.mocked(getAppContext).mockReset();
});

describe('Confluence invoking-user transport', () => {
  it('uses exactly the three fixed GET routes with encoded cursors, no redirects or app elevation', async () => {
    request.mockResolvedValue(response());
    await confluenceReader.read('page', '123');
    await confluenceReader.read('versions', '123');
    await confluenceReader.read('labels', '123');
    await confluenceReader.read('versions', '123', 'x&y=/');
    await confluenceReader.read('labels', '123', 'x&y=/');
    expect(request.mock.calls.map((c) => c[0])).toEqual([
      '/wiki/api/v2/pages/123?body-format=atlas_doc_format&include-labels=true&include-version=true',
      '/wiki/api/v2/pages/123/versions?limit=20',
      '/wiki/api/v2/pages/123/labels?limit=50',
      '/wiki/api/v2/pages/123/versions?limit=20&cursor=x%26y%3D%2F',
      '/wiki/api/v2/pages/123/labels?limit=50&cursor=x%26y%3D%2F',
    ]);
    expect(asUser).toHaveBeenCalledTimes(5);
    expect(asApp).not.toHaveBeenCalled();
    for (const call of request.mock.calls)
      expect(call[1]).toEqual({
        method: 'GET',
        headers: { Accept: 'application/json' },
        redirect: 'error',
      });
  });
  it.each([
    [401, 'unavailable', 'authentication-required'],
    [403, 'denied', 'access-denied'],
    [404, 'unavailable', 'not-found-or-inaccessible'],
    [429, 'failed', 'rate-limited'],
    [500, 'failed', 'upstream-error'],
  ])(
    'maps HTTP %s neutrally without reading error bodies or retrying',
    async (status, state, reason) => {
      const result = response(Number(status), 'private response');
      request.mockResolvedValue(result);
      expect(await confluenceReader.read('page', '123')).toMatchObject({
        state,
        reason,
        attemptedAt: expect.any(String),
      });
      expect(result.text).not.toHaveBeenCalled();
      expect(request).toHaveBeenCalledTimes(1);
    },
  );
  it.each([
    ['NEEDS_AUTHENTICATION_ERR', 'unavailable', 'authentication-required'],
    ['REQUEST_EGRESS_ALLOWLIST_ERR', 'unavailable', 'request-not-allowed'],
    ['Error', 'failed', 'upstream-error'],
  ])('handles structured SDK %s without guessing connection state', async (name, state, reason) => {
    request.mockRejectedValue(Object.assign(new Error('not exposed'), { name }));
    expect(await confluenceReader.read('page', '123')).toMatchObject({ state, reason });
  });
  it.each([
    ['invalid JSON', 'not JSON', 'malformed'],
    ['oversized response', 'x'.repeat(1000001), 'response-limit'],
  ])('bounds parsing (%s)', async (_label, body, reason) => {
    request.mockResolvedValue(response(200, body));
    expect(await confluenceReader.read('page', '123')).toMatchObject({ state: 'failed', reason });
  });
  it('accepts a page only when Confluence reports status "current"', async () => {
    request.mockResolvedValue(response(200, JSON.stringify({ id: '123', status: 'current' })));
    expect(await confluenceReader.read('page', '123')).toMatchObject({
      state: 'available',
      data: { id: '123', status: 'current' },
    });
  });
  it.each(['trashed', 'draft', 'archived', 'historical', 'deleted', 'any', 'CURRENT', ''])(
    'treats a 200 page with status %j as unavailable (not-current) and returns no content',
    async (status) => {
      request.mockResolvedValue(
        response(200, JSON.stringify({ id: '123', status, title: 'Private title' })),
      );
      const result = await confluenceReader.read('page', '123');
      expect(result).toEqual({
        state: 'unavailable',
        reason: 'not-current',
        attemptedAt: expect.any(String),
      });
      expect(JSON.stringify(result)).not.toContain('Private title');
    },
  );
  it.each([
    ['missing', { id: '123' }],
    ['non-string', { id: '123', status: 1 }],
    ['null body', null],
    ['array body', [{ status: 'current' }]],
  ])('treats a page with a %s status as malformed', async (_label, body) => {
    request.mockResolvedValue(response(200, JSON.stringify(body)));
    expect(await confluenceReader.read('page', '123')).toMatchObject({
      state: 'failed',
      reason: 'malformed',
    });
  });
  it('does not apply the page status check to label and version lists', async () => {
    request.mockResolvedValue(response(200, JSON.stringify({ results: [] })));
    expect(await confluenceReader.read('labels', '123')).toMatchObject({ state: 'available' });
    expect(await confluenceReader.read('versions', '123')).toMatchObject({ state: 'available' });
  });
  it('rejects invalid identifiers and cursors before transport', async () => {
    await expect(confluenceReader.read('page', '../123')).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    await expect(confluenceReader.read('labels', '123', 'x'.repeat(4097))).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect(request).not.toHaveBeenCalled();
  });
});

describe('runtime-only connection evidence', () => {
  function install(aris?: string[]) {
    vi.mocked(getAppContext).mockReturnValue({
      installation: aris ? { contexts: aris.map((ari) => ({ toString: () => ari })) } : undefined,
    } as ReturnType<typeof getAppContext>);
  }
  it('distinguishes a known absent same-site connection from missing/ambiguous runtime metadata', () => {
    install(['ari:cloud:jira::site/cloud-1']);
    expect(confluenceConnection('cloud-1')).toBe('not-connected');
    install(['ari:cloud:jira::site/cloud-1', 'ari:cloud:confluence::site/cloud-1']);
    expect(confluenceConnection('cloud-1')).toBe('connected');
    install(['ari:cloud:jira::site/cloud-1', 'unrecognized']);
    expect(confluenceConnection('cloud-1')).toBe('unknown');
    install();
    expect(confluenceConnection('cloud-1')).toBe('unknown');
    install([]);
    expect(confluenceConnection('cloud-1')).toBe('unknown');
    install(['ari:cloud:confluence::site/another-cloud']);
    expect(confluenceConnection('cloud-1')).toBe('unknown');
    expect(confluenceConnection(undefined)).toBe('unknown');
    expect(request).not.toHaveBeenCalled();
  });
});

describe('non-current pages across collection, release collection and drift (6.1.0)', () => {
  const origin = 'https://contextguard-dev.atlassian.net';
  const adf = JSON.stringify(
    document({
      type: 'paragraph',
      content: [{ type: 'text', text: 'Status: Superseded by ADR-09' }],
    }),
  );
  const page = (id: string, status: string) =>
    response(
      200,
      JSON.stringify({
        id,
        status,
        title: `Page ${id}`,
        ownerId: null,
        version: { number: 2, createdAt: '2026-12-01T09:00:00.000Z' },
        body: { atlas_doc_format: { value: adf } },
      }),
    );
  const statusById: Record<string, string> = { '11': 'trashed', '12': 'current' };
  beforeEach(() => {
    request.mockImplementation(async (path: string) => {
      const id = /pages\/(\d+)/.exec(path)![1]!;
      return path.includes('/labels') || path.includes('/versions')
        ? response(200, JSON.stringify({ results: [], _links: {} }))
        : page(id, statusById[id]!);
    });
  });
  const candidate = (pageId: string, issue: ReleaseIssue) => {
    const refs = referencesFor(document(textLink(pageUrl(pageId))));
    if (refs.state !== 'available') throw new Error('fixture');
    return {
      pageId,
      url: `/wiki/pages/viewpage.action?pageId=${pageId}`,
      reference: refs.references[0]!,
      referencedBy: [
        {
          issueId: issue.id,
          issueKey: issue.key,
          issueUrl: issue.url,
          collectedAt: '2026-12-12T00:00:00.000Z',
        },
      ],
    };
  };

  it('never normalises a trashed page, and skips its labels and versions', async () => {
    const collector = new ConfluenceCollector(confluenceReader, () => 'connected');
    const issue = { ...blockerIssue };
    const trashed = await collector.collect(candidate('11', issue).reference, origin, 'cloud-1');
    expect(trashed.page).toMatchObject({ state: 'unavailable', reason: 'not-current' });
    expect(trashed.labels).toEqual({ state: 'not-requested' });
    expect(trashed.versions).toEqual({ state: 'not-requested' });
    expect(JSON.stringify(trashed)).not.toContain('Superseded');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('excludes a trashed page from release collection and drift evidence', async () => {
    const collector = new ConfluenceCollector(confluenceReader, () => 'connected');
    const issue: ReleaseIssue = {
      ...blockerIssue,
      descriptionReferences: referencesFor(
        document(textLink(pageUrl('11')), textLink(pageUrl('12'))),
      ),
    };
    const result = await collector.collectForRelease(
      [candidate('11', issue), candidate('12', issue)],
      origin,
      'cloud-1',
      { jiraHasMore: false, jiraDescriptionsPartial: false },
    );
    if (result.state !== 'completed') throw new Error('expected completed');
    expect(result.pageStates.map((state) => [state.pageId, state.state])).toEqual([
      ['11', 'unavailable'],
      ['12', 'collected'],
    ]);
    expect(result.pageStates[0]).toMatchObject({ reason: 'not-current' });
    expect(JSON.stringify(result.pageStates[0])).not.toContain('Superseded');

    const drift = evaluateDecisionDrift(
      assembleReleaseContext(
        { ...blockerContext, issues: [issue] },
        { confluence: toConfluenceSourceResult(result) },
      ),
    );
    const byPage = (id: string) => drift.evaluations.filter((e) => e.targetId === id);
    expect(byPage('11')).toEqual([
      expect.objectContaining({
        outcome: 'not-evaluated',
        reason: expect.stringContaining('(not-current)'),
      }),
    ]);
    // The same content on a current page is still evidence for the deterministic rule.
    expect(byPage('12').some((e) => e.outcome === 'match')).toBe(true);
  });
});
