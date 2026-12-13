import type { ContextField } from '../../shared/types/release';
import type {
  EvidenceItems,
  JiraComment,
  JiraComments,
  JiraFixVersion,
  JiraIssueContext,
  JiraIssueLink,
  JiraObject,
  JiraPerson,
} from '../../shared/types/jiraContext';
import {
  extractAcceptanceCriteria,
  extractJiraText,
  TEXT_LIMITS,
} from '../../shared/context/adfText';

const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined;
const id = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[1-9]\d*$/.test(value) ? value : undefined;
const count = (value: unknown): number | undefined =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : undefined;
const timestamp = (value: unknown): string | undefined => {
  const result = text(value);
  const match = result?.match(
    /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.\d+)?(?:Z|[+-]\d\d:?\d\d)$/,
  );
  if (!result || !match || !Number.isFinite(Date.parse(result))) return undefined;
  const calendar = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00.000Z`);
  if (
    calendar.getUTCFullYear() !== Number(match[1]) ||
    calendar.getUTCMonth() + 1 !== Number(match[2]) ||
    calendar.getUTCDate() !== Number(match[3]) ||
    Number(match[4]) > 23 ||
    Number(match[5]) > 59 ||
    Number(match[6]) > 59
  )
    return undefined;
  return result;
};
const unavailable = (reason: 'missing' | 'malformed' = 'malformed') => ({
  state: 'unavailable' as const,
  reason,
});

function person(value: unknown): JiraPerson | undefined {
  const raw = object(value);
  if (!raw || (!text(raw.accountId) && !text(raw.displayName))) return undefined;
  return {
    accountId: text(raw.accountId),
    displayName: text(raw.displayName),
    ...(typeof raw.active === 'boolean' ? { active: raw.active } : {}),
  };
}

function personField(
  fields: Record<string, unknown>,
  name: string,
): ContextField<JiraPerson | null> {
  if (!Object.hasOwn(fields, name)) return unavailable('missing');
  if (fields[name] === null) return { state: 'available', value: null };
  const result = person(fields[name]);
  return result ? { state: 'available', value: result } : unavailable();
}

function issueObject(value: unknown): JiraObject | undefined {
  const raw = object(value);
  const issueId = id(raw?.id);
  const key = text(raw?.key);
  return issueId && key
    ? { id: issueId, key, summary: text(object(raw?.fields)?.summary) }
    : undefined;
}

function linkedStatus(value: unknown): JiraIssueLink['targetStatus'] {
  const status = object(object(object(value)?.fields)?.status);
  const categoryKey = text(object(status?.statusCategory)?.key)?.trim().toLowerCase();
  const name = text(status?.name)?.trim();
  return categoryKey && categoryKey.length <= 64
    ? { ...(name && name.length <= 100 ? { name } : {}), categoryKey }
    : undefined;
}

const ITEM_LIMIT = 100;
function items<T>(
  fields: Record<string, unknown>,
  name: string,
  normalize: (value: unknown) => T | undefined,
  identity: (value: T) => string,
): EvidenceItems<T> {
  if (!Object.hasOwn(fields, name)) return unavailable('missing');
  const values = fields[name];
  if (!Array.isArray(values)) return unavailable();
  const valid = new Map<string, T>();
  let omitted = Math.max(0, values.length - ITEM_LIMIT);
  const reasons = new Set<string>();
  if (omitted) reasons.add('item-limit');
  for (const raw of values.slice(0, ITEM_LIMIT)) {
    const value = normalize(raw);
    if (!value) {
      omitted++;
      reasons.add('malformed-item');
    } else valid.set(identity(value), value);
  }
  return {
    state: reasons.size ? 'partial' : 'available',
    items: [...valid.values()],
    omitted,
    reasons: [...reasons],
  };
}

function link(value: unknown): JiraIssueLink | undefined {
  const raw = object(value);
  const type = object(raw?.type);
  const typeId = id(type?.id);
  const name = text(type?.name),
    inward = text(type?.inward),
    outward = text(type?.outward);
  const linkId = id(raw?.id);
  if (!raw || Object.hasOwn(raw, 'inwardIssue') === Object.hasOwn(raw, 'outwardIssue'))
    return undefined;
  const inwardTarget = issueObject(raw?.inwardIssue);
  const outwardTarget = issueObject(raw?.outwardIssue);
  if (
    !linkId ||
    !typeId ||
    !name ||
    !inward ||
    !outward ||
    Boolean(inwardTarget) === Boolean(outwardTarget)
  )
    return undefined;
  // Preserve Jira's returned direction and labels; do not infer blockers/dependency readiness.
  const direction = inwardTarget ? 'inward' : 'outward';
  const targetStatus = linkedStatus(inwardTarget ? raw.inwardIssue : raw.outwardIssue);
  return {
    id: linkId,
    direction,
    type: { id: typeId, name, inward, outward },
    relationship: direction === 'inward' ? inward : outward,
    target: (inwardTarget ?? outwardTarget)!,
    ...(targetStatus ? { targetStatus } : {}),
    basis: 'jira-issue-link',
  };
}

function version(value: unknown): JiraFixVersion | undefined {
  const raw = object(value);
  const versionId = id(raw?.id),
    name = text(raw?.name);
  return versionId && name
    ? {
        id: versionId,
        name,
        ...(typeof raw?.released === 'boolean' ? { released: raw.released } : {}),
        ...(typeof raw?.archived === 'boolean' ? { archived: raw.archived } : {}),
      }
    : undefined;
}

function comments(fields: Record<string, unknown>): JiraComments {
  if (!Object.hasOwn(fields, 'comment')) return { evidence: unavailable('missing') };
  const raw = object(fields.comment);
  if (!raw) return { evidence: unavailable() };
  let remainingCommentText: number = TEXT_LIMITS.characters;
  const evidence = items(
    raw,
    'comments',
    (value): JiraComment | undefined => {
      const comment = object(value);
      const commentId = id(comment?.id);
      if (!commentId || !comment) return undefined;
      const body =
        comment.body === null
          ? unavailable()
          : extractJiraText(comment.body, Object.hasOwn(comment, 'body'), remainingCommentText);
      if (body.state !== 'unavailable') remainingCommentText -= body.text.length;
      return {
        id: commentId,
        author: personField(comment, 'author'),
        body,
        created: timestamp(comment.created),
        updated: timestamp(comment.updated),
      };
    },
    (value) => value.id,
  );
  const startAt = count(raw.startAt),
    total = count(raw.total);
  if (evidence.state === 'unavailable') return { evidence, startAt, total };
  const returned = Array.isArray(raw.comments) ? raw.comments.length : 0;
  const consistent = startAt !== undefined && total !== undefined && startAt + returned <= total;
  const hasMore = consistent ? startAt + returned < total : undefined;
  const reasons = new Set(evidence.reasons);
  if (!consistent) reasons.add('comment-coverage-unavailable');
  if (hasMore || (startAt !== undefined && startAt > 0)) reasons.add('comment-pages-not-collected');
  if (
    evidence.items.some(
      (item) => item.body.state !== 'available' || item.author.state !== 'available',
    )
  )
    reasons.add('comment-evidence-unavailable');
  return {
    evidence: { ...evidence, state: reasons.size ? 'partial' : 'available', reasons: [...reasons] },
    startAt,
    total,
    hasMore,
  };
}

export function normalizeJiraContext(
  fields: Record<string, unknown>,
  issueKey: string,
  collectedAt: string,
): JiraIssueContext {
  const reporter = personField(fields, 'reporter'),
    assignee = personField(fields, 'assignee');
  const description = extractJiraText(fields.description, Object.hasOwn(fields, 'description'));
  const collectedComments = comments(fields);
  const people: JiraPerson[] = [];
  let participantPartial = false;
  for (const field of [reporter, assignee]) {
    if (field.state === 'available') {
      if (field.value) people.push(field.value);
    } else participantPartial = true;
  }
  if (collectedComments.evidence.state !== 'unavailable') {
    for (const comment of collectedComments.evidence.items)
      if (comment.author.state === 'available' && comment.author.value)
        people.push(comment.author.value);
    if (collectedComments.evidence.state === 'partial') participantPartial = true;
  } else participantPartial = true;
  // Names alone are not stable identities: retain separate observations instead of conflating people.
  const participants: JiraPerson[] = [];
  const accountIds = new Set<string>();
  for (const person of people) {
    if (!person.accountId || !accountIds.has(person.accountId)) participants.push(person);
    if (person.accountId) accountIds.add(person.accountId);
  }
  let parent: ContextField<JiraObject | null> = unavailable('missing');
  if (Object.hasOwn(fields, 'parent')) {
    const value = issueObject(fields.parent);
    parent =
      fields.parent === null
        ? { state: 'available', value: null }
        : value
          ? { state: 'available', value }
          : unavailable();
  }
  const updatedAt = timestamp(fields.updated);
  return {
    reporter,
    assignee,
    participants: {
      state: participantPartial ? 'partial' : 'available',
      items: participants,
      omitted: 0,
      reasons: participantPartial ? ['limited-returned-participant-evidence'] : [],
    },
    participantBasis: 'returned-assignee-reporter-comment-authors',
    links: items(
      fields,
      'issuelinks',
      link,
      (value) => `${value.id}:${value.direction}:${value.target.id}`,
    ),
    parent,
    children: items(fields, 'subtasks', issueObject, (value) => value.id),
    fixVersions: items(fields, 'fixVersions', version, (value) => value.id),
    description,
    acceptanceCriteria: extractAcceptanceCriteria(fields.description, description),
    comments: collectedComments,
    recentActivity: updatedAt
      ? { state: 'available', value: { updatedAt } }
      : unavailable(Object.hasOwn(fields, 'updated') ? 'malformed' : 'missing'),
    evidence: { issueKey, url: `/browse/${encodeURIComponent(issueKey)}`, collectedAt },
  };
}
