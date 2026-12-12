import { describe, expect, it } from 'vitest';
import { sanitizeClaimText } from '../../src/shared/semantic/redaction';

describe('sanitizeClaimText', () => {
  it('redacts emails, account IDs, URLs and token shapes, counting each kind', () => {
    const input = [
      'Mail dana@example.com or ops.team+pay@corp.example.org.',
      'Owner 557058:aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee and legacy 5b10ac8d82e05b22cc7d4ef5.',
      'See https://example.com/runbook?token=abc and http://user:pw@host.example/x.',
      'Keys: ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz sk-abcdefghijklmnop1234 ghp_abcdefghijklmnopqrstuvwxyz12',
      'xoxb-1234567890-abcdef AKIAABCDEFGHIJKLMNOP Bearer abcdefghijklmnop.qrstuv',
      'JWT eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlLXZhbHVl',
    ].join(' ');
    const { text, counts } = sanitizeClaimText(input);
    expect(text).not.toMatch(
      /@example|557058:|5b10ac8d|https?:|ATATT|sk-|ghp_|xoxb|AKIA|eyJ|Bearer a/,
    );
    expect(counts).toEqual({ email: 2, 'account-id': 2, url: 2, token: 7 });
    expect(text).toContain('[redacted:email]');
    expect(text).toContain('[link]');
  });

  it('redacts PEM blocks as one token and strips control and bidi characters', () => {
    const { text, counts } = sanitizeClaimText(
      'before -----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY----- after\u0007\u202Eend',
    );
    expect(text).toBe('before [redacted:token] after end');
    expect(counts).toEqual({ token: 1 });
  });

  it('leaves ordinary decision prose untouched (no false redaction)', () => {
    const prose = 'Refunds settle within 5 business days; version 2.3 replaces ADR-6 at 10:30 UTC.';
    expect(sanitizeClaimText(prose)).toEqual({ text: prose, counts: {} });
    // 40-hex commit hashes are not 24-hex account IDs.
    const commit = 'Commit 0123456789abcdef0123456789abcdef01234567 shipped.';
    expect(sanitizeClaimText(commit).counts).toEqual({});
  });
});
