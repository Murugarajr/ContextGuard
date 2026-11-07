import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAppContext } from '@forge/api';
import {
  confluenceConnection,
  confluenceReader,
} from '../../src/backend/collectors/confluence.client';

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
