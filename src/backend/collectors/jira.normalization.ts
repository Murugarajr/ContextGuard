import type { ContextField, JiraResolution, ReleaseIssue } from '../../shared/types/release';
import { AppError } from '../utils/errors';
import type { JiraIssueData } from './jira.types';
import { collectDescriptionReferences } from '../../shared/context/descriptionReferences';
import { normalizeJiraContext } from './jira.issueContext';

const object = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim().length > 0 ? value : undefined;

function labels(fields: Record<string, unknown>): ContextField<string[]> {
  if (!Object.hasOwn(fields, 'labels')) return { state: 'unavailable', reason: 'missing' };
  const value = fields.labels;
  if (!Array.isArray(value) || !Array.from(value).every((label) => text(label) !== undefined)) {
    return { state: 'unavailable', reason: 'malformed' };
  }
  return { state: 'available', value: [...value] as string[] };
}

function resolution(fields: Record<string, unknown>): ContextField<JiraResolution | null> {
  if (!Object.hasOwn(fields, 'resolution')) return { state: 'unavailable', reason: 'missing' };
  if (fields.resolution === null) return { state: 'available', value: null };
  const value = object(fields.resolution);
  const id = text(value?.id);
  const name = text(value?.name);
  if (!id || !/^[1-9]\d*$/.test(id) || !name) {
    return { state: 'unavailable', reason: 'malformed' };
  }
  return { state: 'available', value: { id, name } };
}

export function normalizeJiraIssue(issue: JiraIssueData, collectedAt: string): ReleaseIssue {
  const fields = object(issue.fields);
  if (!text(issue.id) || !text(issue.key) || !fields) {
    throw new AppError('UPSTREAM_ERROR', 'Jira returned an invalid issue. Try refreshing.');
  }
  const status = object(fields.status);
  const url = `/browse/${encodeURIComponent(issue.key)}`;
  return {
    id: issue.id,
    key: issue.key,
    summary: text(fields.summary) ?? 'Summary unavailable',
    status: text(status?.name) ?? 'Status unavailable',
    statusCategory: text(object(status?.statusCategory)?.key),
    type: text(object(fields.issuetype)?.name) ?? 'Type unavailable',
    assignee: fields.assignee === null ? null : text(object(fields.assignee)?.displayName),
    updatedAt: text(fields.updated),
    url,
    labels: labels(fields),
    resolution: resolution(fields),
    descriptionReferences: collectDescriptionReferences(fields, {
      type: 'jira-description',
      issueId: issue.id,
      issueKey: issue.key,
      issueUrl: url,
      collectedAt,
    }),
    evidence: { source: 'jira', type: 'jira-issue', objectKey: issue.key, url },
    collectedAt,
    jiraContext: normalizeJiraContext(fields, issue.key, collectedAt),
  };
}
