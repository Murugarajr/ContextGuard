import { buildLinkedBlockerState } from '../../shared/snapshot/compareSnapshot';
import type { ContextField, JiraResolution } from '../../shared/types/release';
import type { ReleaseIssue, ReleaseOption, ReleaseSelection } from '../../shared/types/release';
import {
  SNAPSHOT_LIMITS,
  type SnapshotCoverage,
  type SnapshotIssue,
  type SnapshotLinkedBlockerState,
  type SnapshotSummary,
  type StorageExpiry,
} from '../../shared/types/snapshot';
import { AppError } from '../utils/errors';

export const SNAPSHOT_SCHEMA_VERSION = 1;
export const SNAPSHOT_TTL_DAYS = SNAPSHOT_LIMITS.ttlDays;
export const MAX_SNAPSHOTS_PER_RELEASE = SNAPSHOT_LIMITS.perRelease;
export const MAX_SNAPSHOT_ISSUES = SNAPSHOT_LIMITS.maxIssues;
/** Jira returns at most 50 issues per search page, so two pages cover the 100-issue limit. */
export const SNAPSHOT_SEARCH_PAGES = 2;
/** One listing; more stored entries than this already exceeds the per-release limit. */
export const SNAPSHOT_LIST_LIMIT = 20;
/**
 * Forge KVS stores at most 240 KiB per value; snapshots over 200 KiB are refused before writing.
 * KVS rate limits are 4,000 read units and 4,000 write units per minute per installation, where
 * one unit is 10 KB and each request is rounded up to the next 10 KB. A 200 KiB write therefore
 * uses up to 21 write units. Source: developer.atlassian.com/platform/forge/limits-kvs-ce/
 */
export const MAX_SNAPSHOT_BYTES = 200 * 1024;
/** Forge KVS key rule from the same limits page: at most 500 characters matching this pattern. */
export const FORGE_KEY_PATTERN = /^(?!\s+$)[a-zA-Z0-9:._\s-#]+$/;
export const FORGE_KEY_MAX_LENGTH = 500;

const SNAPSHOT_ID = /^\d{15}-[0-9a-f]{32}$/;
const NUMERIC_ID = /^[1-9]\d{0,19}$/;
const ISO_TIME = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export type StoredSnapshot = {
  schemaVersion: typeof SNAPSHOT_SCHEMA_VERSION;
  snapshotId: string;
  projectId: string;
  release: ReleaseOption;
  savedAt: string;
  expiresAt: string;
  coverage: SnapshotCoverage;
  issues: SnapshotIssue[];
  /** Compact linked-blocker evidence captured at save time; absent on legacy snapshots. */
  linkedBlockers?: SnapshotLinkedBlockerState;
};

export const isSnapshotId = (value: unknown): value is string =>
  typeof value === 'string' && SNAPSHOT_ID.test(value);

/** Validates a client-supplied snapshot ID before it is placed in any storage key. */
export function snapshotIdInput(value: unknown): string {
  if (!isSnapshotId(value)) throw new AppError('INVALID_INPUT', 'Choose a valid saved snapshot.');
  return value;
}

/** Sortable by save time; the 128-bit random suffix keeps concurrent saves on distinct keys. */
export function newSnapshotId(savedAtMs: number, randomHex: string): string {
  const id = `${String(savedAtMs).padStart(15, '0')}-${randomHex}`;
  if (!isSnapshotId(id)) throw new Error('Invalid snapshot ID parts');
  return id;
}

function assertKeyParts(projectId: string, selection: ReleaseSelection) {
  if (
    !NUMERIC_ID.test(projectId) ||
    !NUMERIC_ID.test(selection.id) ||
    (selection.kind !== 'version' && selection.kind !== 'epic')
  )
    throw new Error('Invalid snapshot key parts');
}

function assertForgeKey(key: string): string {
  if (key.length > FORGE_KEY_MAX_LENGTH || !FORGE_KEY_PATTERN.test(key))
    throw new Error('Invalid snapshot storage key');
  return key;
}

/** The trailing colon stops release 42 from matching release 420. */
export function releasePrefix(projectId: string, selection: ReleaseSelection): string {
  assertKeyParts(projectId, selection);
  return assertForgeKey(`snap:v1:p:${projectId}:r:${selection.kind}:${selection.id}:`);
}

export function snapshotKey(
  projectId: string,
  selection: ReleaseSelection,
  snapshotId: string,
): string {
  if (!isSnapshotId(snapshotId)) throw new Error('Invalid snapshot ID');
  return assertForgeKey(`${releasePrefix(projectId, selection)}${snapshotId}`);
}

export function snapshotIdFromKey(key: string, prefix: string): string | undefined {
  if (!key.startsWith(prefix)) return undefined;
  const id = key.slice(prefix.length);
  return isSnapshotId(id) ? id : undefined;
}

const labelsField = (field: ContextField<string[]>): ContextField<string[]> =>
  field.state === 'available'
    ? { state: 'available', value: [...field.value] }
    : { state: 'unavailable', reason: field.reason };

const resolutionField = (
  field: ContextField<JiraResolution | null>,
): ContextField<JiraResolution | null> =>
  field.state === 'available'
    ? {
        state: 'available',
        value: field.value === null ? null : { id: field.value.id, name: field.value.name },
      }
    : { state: 'unavailable', reason: field.reason };

/** Copies only the allowed fields; every object is rebuilt so no source property can slip in.
 * Also used for the current side of a comparison, so no person or description data is returned. */
export function snapshotIssue(issue: ReleaseIssue): SnapshotIssue {
  return {
    id: issue.id,
    key: issue.key,
    summary: issue.summary,
    status: issue.status,
    ...(issue.statusCategory !== undefined ? { statusCategory: issue.statusCategory } : {}),
    type: issue.type,
    labels: labelsField(issue.labels),
    resolution: resolutionField(issue.resolution),
    url: `/browse/${encodeURIComponent(issue.key)}`,
    collectedAt: issue.collectedAt,
  };
}

export function buildSnapshot(input: {
  snapshotId: string;
  projectId: string;
  release: ReleaseOption;
  savedAt: Date;
  collection: {
    issues: ReleaseIssue[];
    pagesRetrieved: number;
    hasMore: boolean;
    firstCollectedAt: string;
    lastCollectedAt: string;
  };
}): StoredSnapshot {
  const { collection } = input;
  const boundedIssues = collection.issues.slice(0, MAX_SNAPSHOT_ISSUES);
  const issues = boundedIssues.map(snapshotIssue);
  return {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    snapshotId: input.snapshotId,
    projectId: input.projectId,
    release: {
      kind: input.release.kind,
      id: input.release.id,
      title: input.release.title,
      status: input.release.status,
      ...(input.release.dueDate !== undefined ? { dueDate: input.release.dueDate } : {}),
    },
    savedAt: input.savedAt.toISOString(),
    expiresAt: new Date(input.savedAt.getTime() + SNAPSHOT_TTL_DAYS * DAY_MS).toISOString(),
    coverage: {
      pagesRetrieved: collection.pagesRetrieved,
      issuesSaved: issues.length,
      hasMore: collection.hasMore || collection.issues.length > MAX_SNAPSHOT_ISSUES,
      firstCollectedAt: collection.firstCollectedAt,
      lastCollectedAt: collection.lastCollectedAt,
    },
    issues,
    linkedBlockers: buildLinkedBlockerState(boundedIssues),
  };
}

export const serializedBytes = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).length;

/** Storage may round its expiry; anything within one day of the saved expiry is a match. */
export const STORAGE_EXPIRY_TOLERANCE_MS = DAY_MS;

/** Compares the expiry storage reports with the expiry saved in the snapshot. */
export function storageExpiryState(
  expiresAt: string,
  storeExpireTime: string | undefined,
): StorageExpiry {
  const stored = storeExpireTime === undefined ? NaN : Date.parse(storeExpireTime);
  if (!Number.isFinite(stored)) return 'missing';
  return Math.abs(stored - Date.parse(expiresAt)) <= STORAGE_EXPIRY_TOLERANCE_MS
    ? 'confirmed'
    : 'mismatch';
}

/** With a storage expiry time (from a listing) the summary says whether storage confirms it. */
export const toSummary = (
  snapshot: StoredSnapshot,
  storage?: { expireTime: string | undefined },
): SnapshotSummary => ({
  snapshotId: snapshot.snapshotId,
  savedAt: snapshot.savedAt,
  expiresAt: snapshot.expiresAt,
  issueCount: snapshot.issues.length,
  hasMore: snapshot.coverage.hasMore,
  ...(storage ? { storageExpiry: storageExpiryState(snapshot.expiresAt, storage.expireTime) } : {}),
});

const pastOrNow = (time: string | undefined, nowMs: number) =>
  time !== undefined && Number.isFinite(Date.parse(time)) && Date.parse(time) <= nowMs;

/** KVS deletes expired keys lazily (up to 48 hours), so expiry is also checked on every read. */
export const isExpired = (
  snapshot: Pick<StoredSnapshot, 'expiresAt'> | undefined,
  storeExpireTime: string | undefined,
  nowMs: number,
) => pastOrNow(storeExpireTime, nowMs) || pastOrNow(snapshot?.expiresAt, nowMs);

/* ---------------------------------------------------------------------------------------------
 * Strict parser. Stored values are untrusted: unknown properties, wrong types, a mismatched
 * project, release or ID, or an unknown schema make the snapshot unreadable. Nothing is guessed.
 * ------------------------------------------------------------------------------------------- */

export type ParsedSnapshot =
  { ok: true; snapshot: StoredSnapshot } | { ok: false; reason: 'unsupported-schema' | 'damaged' };

type Plain = Record<string, unknown>;
const plain = (value: unknown): value is Plain =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function exactKeys(value: unknown, required: string[], optional: string[] = []): value is Plain {
  if (!plain(value)) return false;
  const keys = Object.keys(value);
  return (
    required.every((key) => keys.includes(key)) &&
    keys.every((key) => required.includes(key) || optional.includes(key))
  );
}

const text = (value: unknown, max = 1000): value is string =>
  typeof value === 'string' && value.length <= max;
const isoTime = (value: unknown): value is string =>
  typeof value === 'string' && ISO_TIME.test(value) && Number.isFinite(Date.parse(value));
const count = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

function validLabels(value: unknown): boolean {
  if (exactKeys(value, ['state', 'reason']))
    return (
      value.state === 'unavailable' && (value.reason === 'missing' || value.reason === 'malformed')
    );
  return (
    exactKeys(value, ['state', 'value']) &&
    value.state === 'available' &&
    Array.isArray(value.value) &&
    value.value.length <= 1000 &&
    value.value.every((label) => text(label, 255))
  );
}

function validResolution(value: unknown): boolean {
  if (exactKeys(value, ['state', 'reason']))
    return (
      value.state === 'unavailable' && (value.reason === 'missing' || value.reason === 'malformed')
    );
  if (!exactKeys(value, ['state', 'value']) || value.state !== 'available') return false;
  return (
    value.value === null ||
    (exactKeys(value.value, ['id', 'name']) &&
      text(value.value.id, 32) &&
      NUMERIC_ID.test(value.value.id) &&
      text(value.value.name, 255))
  );
}

function validIssue(value: unknown): boolean {
  return (
    exactKeys(
      value,
      ['id', 'key', 'summary', 'status', 'type', 'labels', 'resolution', 'url', 'collectedAt'],
      ['statusCategory'],
    ) &&
    text(value.id, 20) &&
    NUMERIC_ID.test(value.id) &&
    text(value.key, 255) &&
    value.key.length > 0 &&
    text(value.summary) &&
    text(value.status, 255) &&
    text(value.type, 255) &&
    (value.statusCategory === undefined || text(value.statusCategory, 255)) &&
    validLabels(value.labels) &&
    validResolution(value.resolution) &&
    value.url === `/browse/${encodeURIComponent(value.key)}` &&
    isoTime(value.collectedAt)
  );
}

function validLinkedBlockerFinding(value: unknown): boolean {
  return (
    exactKeys(value, [
      'id',
      'issueId',
      'issueKey',
      'blockerIssueId',
      'blockerIssueKey',
      'blockerStatus',
      'relationship',
    ]) &&
    text(value.id, 64) &&
    text(value.issueId, 20) &&
    NUMERIC_ID.test(value.issueId) &&
    text(value.issueKey, 255) &&
    value.issueKey.length > 0 &&
    text(value.blockerIssueId, 20) &&
    NUMERIC_ID.test(value.blockerIssueId) &&
    text(value.blockerIssueKey, 255) &&
    value.blockerIssueKey.length > 0 &&
    text(value.blockerStatus, 255) &&
    text(value.relationship, 100)
  );
}

function validLinkedBlockerNotEvaluated(value: unknown): boolean {
  return (
    exactKeys(
      value,
      ['issueId', 'issueKey', 'scope', 'reason'],
      ['targetIssueId', 'targetIssueKey'],
    ) &&
    text(value.issueId, 20) &&
    NUMERIC_ID.test(value.issueId) &&
    text(value.issueKey, 255) &&
    value.issueKey.length > 0 &&
    (value.targetIssueId === undefined ||
      (text(value.targetIssueId, 20) && NUMERIC_ID.test(value.targetIssueId))) &&
    (value.targetIssueKey === undefined || text(value.targetIssueKey, 255)) &&
    text(value.scope, 255) &&
    text(value.reason, 500)
  );
}

function validLinkedBlockers(value: unknown): boolean {
  return (
    exactKeys(value, ['linkEvidence', 'findings', 'notEvaluated']) &&
    (value.linkEvidence === 'available' ||
      value.linkEvidence === 'partial' ||
      value.linkEvidence === 'unavailable') &&
    Array.isArray(value.findings) &&
    value.findings.length <= MAX_SNAPSHOT_ISSUES * 20 &&
    value.findings.every(validLinkedBlockerFinding) &&
    Array.isArray(value.notEvaluated) &&
    value.notEvaluated.length <= MAX_SNAPSHOT_ISSUES * 20 &&
    value.notEvaluated.every(validLinkedBlockerNotEvaluated)
  );
}

export function parseStoredSnapshot(
  value: unknown,
  expected: { projectId: string; selection: ReleaseSelection; snapshotId: string },
): ParsedSnapshot {
  if (plain(value) && 'schemaVersion' in value && value.schemaVersion !== SNAPSHOT_SCHEMA_VERSION)
    return { ok: false, reason: 'unsupported-schema' };
  const damaged = { ok: false, reason: 'damaged' } as const;
  if (
    !exactKeys(
      value,
      [
        'schemaVersion',
        'snapshotId',
        'projectId',
        'release',
        'savedAt',
        'expiresAt',
        'coverage',
        'issues',
      ],
      ['linkedBlockers'],
    )
  )
    return damaged;
  const { release, coverage, issues } = value;
  if (
    value.snapshotId !== expected.snapshotId ||
    value.projectId !== expected.projectId ||
    !exactKeys(release, ['kind', 'id', 'title', 'status'], ['dueDate']) ||
    release.kind !== expected.selection.kind ||
    release.id !== expected.selection.id ||
    !text(release.title) ||
    !text(release.status, 255) ||
    (release.dueDate !== undefined && !text(release.dueDate, 64)) ||
    !isoTime(value.savedAt) ||
    !isoTime(value.expiresAt) ||
    !Array.isArray(issues) ||
    issues.length > MAX_SNAPSHOT_ISSUES ||
    !issues.every(validIssue) ||
    new Set(issues.map((issue: Plain) => issue.id)).size !== issues.length ||
    (value.linkedBlockers !== undefined && !validLinkedBlockers(value.linkedBlockers)) ||
    !exactKeys(coverage, [
      'pagesRetrieved',
      'issuesSaved',
      'hasMore',
      'firstCollectedAt',
      'lastCollectedAt',
    ]) ||
    !count(coverage.pagesRetrieved, 1, SNAPSHOT_SEARCH_PAGES) ||
    coverage.issuesSaved !== issues.length ||
    typeof coverage.hasMore !== 'boolean' ||
    !isoTime(coverage.firstCollectedAt) ||
    !isoTime(coverage.lastCollectedAt)
  )
    return damaged;
  return { ok: true, snapshot: value as unknown as StoredSnapshot };
}
