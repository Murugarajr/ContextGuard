import type { ClaimRedactionKind } from '../types/semanticClaims';

export type RedactionCounts = Partial<Record<ClaimRedactionKind, number>>;

/**
 * Applied in order: multi-token secrets first, so a later, narrower pattern never splits them.
 * Replacements are fixed placeholders; matched values are never returned or logged.
 */
const PATTERNS: readonly { kind: ClaimRedactionKind; pattern: RegExp }[] = [
  { kind: 'token', pattern: /-----BEGIN [A-Z ]{3,40}-----[\s\S]*?-----END [A-Z ]{3,40}-----/g },
  { kind: 'token', pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi },
  { kind: 'token', pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { kind: 'token', pattern: /\bATA[TC]T[A-Za-z0-9_=-]{20,}/g },
  { kind: 'token', pattern: /\bsk-[A-Za-z0-9_-]{16,}/g },
  { kind: 'token', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g },
  { kind: 'token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'token', pattern: /\bAKIA[0-9A-Z]{16}\b/g },
  // Every URL is reduced: links may carry credentials, query tokens, or identities.
  { kind: 'url', pattern: /\b(?:https?|ftp):\/\/[^\s<>"')\]]+/gi },
  { kind: 'email', pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  {
    kind: 'account-id',
    pattern: /\b\d{6}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,
  },
  { kind: 'account-id', pattern: /\b[0-9a-f]{24}\b/gi },
];

const PLACEHOLDER: Record<ClaimRedactionKind, string> = {
  token: '[redacted:token]',
  url: '[link]',
  email: '[redacted:email]',
  'account-id': '[redacted:account-id]',
};

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028-\u202E]/g;

/** Strip control/bidi characters, redact secrets and identities, and collapse whitespace. */
export function sanitizeClaimText(
  value: string,
  counts: RedactionCounts = {},
): { text: string; counts: RedactionCounts } {
  let text = value.normalize('NFC').replace(CONTROL, ' ');
  for (const { kind, pattern } of PATTERNS) {
    text = text.replace(pattern, () => {
      counts[kind] = (counts[kind] ?? 0) + 1;
      return PLACEHOLDER[kind];
    });
  }
  return { text: text.replace(/\s+/g, ' ').trim(), counts };
}

export function mergeRedactionCounts(target: RedactionCounts, source: RedactionCounts) {
  for (const [kind, count] of Object.entries(source) as [ClaimRedactionKind, number][]) {
    target[kind] = (target[kind] ?? 0) + count;
  }
  return target;
}
