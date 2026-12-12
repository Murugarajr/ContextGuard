import {
  CLAIM_LIMITS,
  CLAIM_SCHEMA_VERSION,
  type ClaimExtractionInput,
  type ClaimInputSegment,
  type ClaimKind,
  type ClaimRejectionReason,
  type ClaimRelationType,
  type OutputRejectionReason,
} from '../types/semanticClaims';

/** A claim that passed every structural and verbatim check; not yet tiered. */
export type ValidatedClaim = {
  id: string;
  subject: string;
  predicate: string;
  object: string;
  constraint: string | null;
  kind: ClaimKind;
  sourceLocation: string;
  evidenceExcerpt: string;
  confidence: number;
  relations: {
    issueKey: string;
    relation: ClaimRelationType;
    issueLocation: string;
    issueExcerpt: string;
    rationale: string;
  }[];
};

export type ClaimValidation =
  | {
      state: 'valid';
      claims: ValidatedClaim[];
      rejected: Partial<Record<ClaimRejectionReason, number>>;
    }
  | { state: 'rejected'; reason: OutputRejectionReason };

const TOP_KEYS = new Set(['schemaVersion', 'pageId', 'pageVersion', 'claims']);
const CLAIM_KEYS = new Set([
  'id',
  'subject',
  'predicate',
  'object',
  'constraint',
  'kind',
  'sourceLocation',
  'evidenceExcerpt',
  'confidence',
  'relations',
]);
const RELATION_KEYS = new Set([
  'issueKey',
  'relation',
  'issueLocation',
  'issueExcerpt',
  'rationale',
]);
const KINDS = new Set<ClaimKind>(['decision', 'requirement', 'constraint']);
const RELATIONS = new Set<ClaimRelationType>(['consistent', 'contradicts', 'unclear']);
/** Segment kinds a claim may cite as its source (issue segments are cited only by relations). */
const CLAIM_SOURCE_KINDS = new Set<ClaimInputSegment['kind']>([
  'title',
  'property',
  'status',
  'label',
  'heading',
  'prose',
]);
const FIELD_LIMITS = { subject: 120, predicate: 60, object: 200, constraint: 200, rationale: 240 };

class ClaimRejected extends Error {
  constructor(public readonly reason: ClaimRejectionReason) {
    super(reason);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Whitespace-normalised comparison form; case and punctuation must match exactly. */
export const normalizeForQuote = (value: string) =>
  value.normalize('NFC').replace(/\s+/g, ' ').trim();

/** True when `excerpt` is a verbatim (whitespace-normalised) substring of `segmentText`. */
export function isVerbatimExcerpt(excerpt: string, segmentText: string): boolean {
  const quote = normalizeForQuote(excerpt);
  const source = normalizeForQuote(segmentText);
  if (!quote || quote.length > CLAIM_LIMITS.excerptCharacters) return false;
  // A very short quote proves little unless it is the whole (short) segment.
  if (quote.length < CLAIM_LIMITS.minExcerptCharacters && quote !== source) return false;
  return source.includes(quote);
}

function text(value: unknown, max: number, optional = false): string | null {
  if (optional && value === null) return null;
  if (typeof value !== 'string' || !value.trim()) throw new ClaimRejected('invalid-field');
  const trimmed = value.trim();
  if (trimmed.length > max) throw new ClaimRejected('field-too-long');
  return trimmed;
}

function onlyKeys(value: Record<string, unknown>, allowed: Set<string>) {
  if (Object.keys(value).some((key) => !allowed.has(key))) throw new ClaimRejected('unknown-field');
}

/** Accept bare JSON, or JSON wrapped in exactly one surrounding Markdown code fence. */
function parse(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/i.exec(trimmed);
  return JSON.parse(fenced ? fenced[1]! : trimmed);
}

/**
 * Strictly validate raw model output against the input that was actually sent. Any whole-response
 * problem rejects everything; a bad claim is dropped and counted, never repaired or shown.
 */
export function validateClaimOutput(raw: string, input: ClaimExtractionInput): ClaimValidation {
  if (!raw.trim()) return { state: 'rejected', reason: 'empty-output' };
  if (raw.length > CLAIM_LIMITS.rawOutputCharacters)
    return { state: 'rejected', reason: 'output-too-large' };
  let parsed: unknown;
  try {
    parsed = parse(raw);
  } catch {
    return { state: 'rejected', reason: 'not-json' };
  }
  if (!isRecord(parsed)) return { state: 'rejected', reason: 'not-object' };
  if (Object.keys(parsed).some((key) => !TOP_KEYS.has(key)))
    return { state: 'rejected', reason: 'unknown-field' };
  if (parsed.schemaVersion !== CLAIM_SCHEMA_VERSION)
    return { state: 'rejected', reason: 'schema-version-mismatch' };
  if (parsed.pageId !== input.pageId || parsed.pageVersion !== input.pageVersion)
    return { state: 'rejected', reason: 'page-mismatch' };
  if (!Array.isArray(parsed.claims)) return { state: 'rejected', reason: 'claims-not-array' };
  if (parsed.claims.length > CLAIM_LIMITS.maxClaims)
    return { state: 'rejected', reason: 'too-many-claims' };

  const segments = new Map(input.segments.map((segment) => [segment.id, segment]));
  const issueKeys = new Set(input.segments.flatMap((s) => (s.issueKey ? [s.issueKey] : [])));
  const rejected: Partial<Record<ClaimRejectionReason, number>> = {};
  const claims: ValidatedClaim[] = [];
  const seenIds = new Set<string>();
  const seenTriples = new Set<string>();

  for (const candidate of parsed.claims) {
    try {
      const claim = validateClaim(candidate, segments, issueKeys);
      const triple = [claim.subject, claim.predicate, claim.object]
        .map((part) => normalizeForQuote(part).toLowerCase())
        .join('\u0000');
      if (seenIds.has(claim.id) || seenTriples.has(triple)) throw new ClaimRejected('duplicate');
      seenIds.add(claim.id);
      seenTriples.add(triple);
      claims.push(claim);
    } catch (error) {
      if (!(error instanceof ClaimRejected)) throw error;
      rejected[error.reason] = (rejected[error.reason] ?? 0) + 1;
    }
  }
  return { state: 'valid', claims, rejected };
}

function validateClaim(
  value: unknown,
  segments: Map<string, ClaimInputSegment>,
  issueKeys: Set<string>,
): ValidatedClaim {
  if (!isRecord(value)) throw new ClaimRejected('invalid-field');
  onlyKeys(value, CLAIM_KEYS);
  if (typeof value.id !== 'string' || !/^c(?:[1-9]|1[0-2])$/.test(value.id))
    throw new ClaimRejected('invalid-field');
  const subject = text(value.subject, FIELD_LIMITS.subject)!;
  const predicate = text(value.predicate, FIELD_LIMITS.predicate)!;
  const object = text(value.object, FIELD_LIMITS.object)!;
  const constraint = text(value.constraint, FIELD_LIMITS.constraint, true);
  if (typeof value.kind !== 'string' || !KINDS.has(value.kind as ClaimKind))
    throw new ClaimRejected('invalid-field');
  if (typeof value.sourceLocation !== 'string') throw new ClaimRejected('invalid-field');
  const source = segments.get(value.sourceLocation);
  if (!source || !CLAIM_SOURCE_KINDS.has(source.kind)) throw new ClaimRejected('unknown-source');
  if (typeof value.evidenceExcerpt !== 'string') throw new ClaimRejected('invalid-field');
  if (!isVerbatimExcerpt(value.evidenceExcerpt, source.text))
    throw new ClaimRejected('excerpt-not-verbatim');
  if (
    typeof value.confidence !== 'number' ||
    !Number.isFinite(value.confidence) ||
    value.confidence < 0 ||
    value.confidence > 1
  )
    throw new ClaimRejected('invalid-confidence');
  if (!Array.isArray(value.relations)) throw new ClaimRejected('invalid-field');
  if (value.relations.length > CLAIM_LIMITS.maxRelationsPerClaim)
    throw new ClaimRejected('too-many-relations');

  const relations = value.relations.map((relation) => {
    if (!isRecord(relation)) throw new ClaimRejected('invalid-field');
    onlyKeys(relation, RELATION_KEYS);
    if (typeof relation.issueKey !== 'string' || !issueKeys.has(relation.issueKey))
      throw new ClaimRejected('unknown-issue');
    if (
      typeof relation.relation !== 'string' ||
      !RELATIONS.has(relation.relation as ClaimRelationType)
    )
      throw new ClaimRejected('invalid-field');
    const location = relation.issueLocation;
    if (
      location !== `jira:${relation.issueKey}:summary` &&
      location !== `jira:${relation.issueKey}:ac`
    )
      throw new ClaimRejected('unknown-issue');
    const issueSegment = segments.get(location);
    if (!issueSegment) throw new ClaimRejected('unknown-issue');
    if (
      typeof relation.issueExcerpt !== 'string' ||
      !isVerbatimExcerpt(relation.issueExcerpt, issueSegment.text)
    )
      throw new ClaimRejected('relation-excerpt-not-verbatim');
    return {
      issueKey: relation.issueKey,
      relation: relation.relation as ClaimRelationType,
      issueLocation: location,
      issueExcerpt: normalizeForQuote(relation.issueExcerpt),
      rationale: text(relation.rationale, FIELD_LIMITS.rationale)!,
    };
  });

  return {
    id: value.id,
    subject,
    predicate,
    object,
    constraint,
    kind: value.kind as ClaimKind,
    sourceLocation: source.id,
    evidenceExcerpt: normalizeForQuote(value.evidenceExcerpt),
    confidence: value.confidence,
    relations,
  };
}
