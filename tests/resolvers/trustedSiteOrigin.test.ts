import { describe, expect, it } from 'vitest';
import { trustedSiteOrigin } from '../../src/backend/permissions/accessControl';

/** An HTTPS root origin whose total string length is exact, padded only in the hostname. */
function rootOriginOfLength(length: number): string {
  const prefix = 'https://';
  let remaining = length - prefix.length;
  const labels: string[] = [];
  while (remaining > 63) {
    labels.push('a'.repeat(62));
    remaining -= 63;
  }
  labels.push('a'.repeat(remaining));
  return `${prefix}${labels.join('.')}`;
}

/** Proves every non-length rule would accept the value, so only the length bound can reject it. */
function expectOtherwiseValidRoot(baseUrl: string) {
  const url = new URL(baseUrl);
  expect(url.protocol).toBe('https:');
  expect(url.username).toBe('');
  expect(url.password).toBe('');
  expect(url.search).toBe('');
  expect(url.hash).toBe('');
  expect(url.pathname).toBe('/');
  expect(url.port).toBe('');
  expect(url.origin).toBe(baseUrl);
}

describe('trustedSiteOrigin', () => {
  it('rejects a username without a password', () => {
    const baseUrl = 'https://user@example.com/';
    const url = new URL(baseUrl);
    expect(url.username).toBe('user');
    expect(url.password).toBe('');
    expect(trustedSiteOrigin({ baseUrl })).toEqual({ ok: false, reason: 'credentials' });
  });

  it('rejects a password without a username', () => {
    const baseUrl = 'https://:pw@example.com/';
    const url = new URL(baseUrl);
    expect(url.username).toBe('');
    expect(url.password).toBe('pw');
    expect(trustedSiteOrigin({ baseUrl })).toEqual({ ok: false, reason: 'credentials' });
  });

  it('accepts an otherwise-valid root origin at exactly 2048 characters', () => {
    const baseUrl = rootOriginOfLength(2048);
    expect(baseUrl).toHaveLength(2048);
    expectOtherwiseValidRoot(baseUrl);
    expect(trustedSiteOrigin({ baseUrl })).toEqual({ ok: true, origin: baseUrl });
  });

  it('rejects an otherwise-valid root origin at 2049 characters', () => {
    const baseUrl = rootOriginOfLength(2049);
    expect(baseUrl).toHaveLength(2049);
    expectOtherwiseValidRoot(baseUrl);
    expect(trustedSiteOrigin({ baseUrl })).toEqual({ ok: false, reason: 'too-long' });
  });

  it.each([
    ['https://example.com', 'https://example.com'],
    ['https://example.com/', 'https://example.com'],
    ['https://example.com:443', 'https://example.com'],
    ['https://contextguard-dev.atlassian.net', 'https://contextguard-dev.atlassian.net'],
  ])('accepts the HTTPS root %s', (baseUrl, origin) => {
    expect(trustedSiteOrigin({ baseUrl })).toEqual({ ok: true, origin });
  });

  // Each input breaks exactly one rule, so removing that rule's branch changes the result.
  it.each([
    ['not-object', null],
    ['not-object', 'https://example.com'],
    ['not-object', ['https://example.com']],
    ['not-object', 42],
    ['missing', {}],
    ['missing', { baseUrl: undefined }],
    ['missing', { baseUrl: '' }],
    ['missing', { self: 'https://example.com/rest/api/3/project/100' }],
    ['not-string', { baseUrl: 123 }],
    ['not-string', { baseUrl: null }],
    ['unparsable', { baseUrl: 'not a url' }],
    ['not-https', { baseUrl: 'http://example.com' }],
    ['path', { baseUrl: 'https://example.com/jira' }],
    ['path', { baseUrl: 'https://api.atlassian.com/ex/jira/cloud-1' }],
    ['query', { baseUrl: 'https://example.com/?x=1' }],
    ['fragment', { baseUrl: 'https://example.com/#x' }],
    ['port', { baseUrl: 'https://example.com:8443' }],
  ] as const)('reports %s for %j', (reason, value) => {
    expect(trustedSiteOrigin(value)).toEqual({ ok: false, reason });
  });
});
