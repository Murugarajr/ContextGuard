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
    expect(trustedSiteOrigin({ baseUrl })).toBeUndefined();
  });

  it('accepts an otherwise-valid root origin at exactly 2048 characters', () => {
    const baseUrl = rootOriginOfLength(2048);
    expect(baseUrl).toHaveLength(2048);
    expectOtherwiseValidRoot(baseUrl);
    expect(trustedSiteOrigin({ baseUrl })).toBe(baseUrl);
  });

  it('rejects an otherwise-valid root origin at 2049 characters', () => {
    const baseUrl = rootOriginOfLength(2049);
    expect(baseUrl).toHaveLength(2049);
    expectOtherwiseValidRoot(baseUrl);
    expect(trustedSiteOrigin({ baseUrl })).toBeUndefined();
  });
});
