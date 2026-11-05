import { describe, expect, it } from 'vitest';
import { normalizeJiraIssue } from '../../src/backend/collectors/jira.normalization';
import { issue } from '../fixtures/jira';
import { document, pageUrl, textLink } from '../fixtures/descriptions';

const collectedAt = '2026-11-04T12:00:00.000Z';
const normalize = (fields: Record<string, unknown>) =>
  normalizeJiraIssue({ ...issue, fields: { ...issue.fields, ...fields } }, collectedAt);

describe('Jira issue context normalization', () => {
  it('collects description evidence with the normalized issue identity and successful-read timestamp', () => {
    const result = normalize({ description: document(textLink(pageUrl('123'))) });
    expect(result.descriptionReferences).toMatchObject({
      state: 'available',
      extraction: 'complete',
      source: {
        type: 'jira-description',
        issueId: '101',
        issueKey: 'PAY-1',
        issueUrl: '/browse/PAY-1',
        collectedAt,
      },
      references: [
        {
          pageId: '123',
          relationship: 'references',
          basis: 'hyperlink-in-collected-description',
          source: { collectedAt, issueKey: 'PAY-1' },
        },
      ],
    });
    expect(normalize({}).descriptionReferences).toEqual({
      state: 'unavailable',
      reason: 'missing',
    });
    expect(normalize({ description: null }).descriptionReferences).toMatchObject({
      state: 'available',
      references: [],
    });
    expect(normalize({ description: 'invalid' }).descriptionReferences).toEqual({
      state: 'unavailable',
      reason: 'malformed',
    });
  });
  it('preserves known labels and resolution, identity, status category, owner, and evidence', () => {
    const result = normalize({
      labels: ['release-blocker', 'payments'],
      resolution: { id: '10000', name: 'Fixed', description: 'Not part of the contract' },
      assignee: { displayName: 'Test Owner' },
    });
    expect(result).toMatchObject({
      id: '101',
      key: 'PAY-1',
      summary: 'Verify refund receipt',
      type: 'Task',
      status: 'In progress',
      statusCategory: 'indeterminate',
      assignee: 'Test Owner',
      labels: { state: 'available', value: ['release-blocker', 'payments'] },
      resolution: { state: 'available', value: { id: '10000', name: 'Fixed' } },
      collectedAt,
      evidence: { source: 'jira', type: 'jira-issue', objectKey: 'PAY-1', url: '/browse/PAY-1' },
    });
  });

  it('preserves explicitly empty labels and null resolution without confusing them with absence', () => {
    expect(normalize({ labels: [], resolution: null })).toMatchObject({
      labels: { state: 'available', value: [] },
      resolution: { state: 'available', value: null },
    });
    expect(normalize({})).toMatchObject({
      labels: { state: 'unavailable', reason: 'missing' },
      resolution: { state: 'unavailable', reason: 'missing' },
    });
  });

  it.each([null, undefined, 'payments', 0, {}, [null], [1], ['valid', false], [''], ['   ']])(
    'treats malformed labels %j as unavailable, without filtering them into a known empty list',
    (labels) => {
      expect(normalize({ labels }).labels).toEqual({ state: 'unavailable', reason: 'malformed' });
    },
  );

  it.each([
    undefined,
    'Fixed',
    false,
    0,
    [],
    {},
    { id: '1' },
    { name: 'Fixed' },
    { id: 1, name: 'Fixed' },
    { id: '1', name: '' },
    { id: 'invalid', name: 'Fixed' },
  ])('treats malformed resolution %j as unavailable, not unresolved', (resolution) => {
    expect(normalize({ resolution }).resolution).toEqual({
      state: 'unavailable',
      reason: 'malformed',
    });
  });

  it('constructs a local evidence URL by encoding the entire issue key', () => {
    const result = normalizeJiraIssue({ ...issue, key: 'PAY-1/?# <test>' }, collectedAt);
    expect(result.evidence.url).toBe('/browse/PAY-1%2F%3F%23%20%3Ctest%3E');
    expect(result.url).toBe(result.evidence.url);
  });

  it('does not infer status category or resolution from a display name', () => {
    const result = normalize({ status: { name: 'Done' } });
    expect(result.status).toBe('Done');
    expect(result.statusCategory).toBeUndefined();
    expect(result.resolution).toEqual({ state: 'unavailable', reason: 'missing' });
  });

  it.each([undefined, {}, 'Owner', { displayName: 42 }])(
    'does not call unavailable owner data %j unassigned',
    (assignee) => {
      expect(normalize({ assignee }).assignee).toBeUndefined();
    },
  );

  it('rejects malformed issue identity instead of inventing evidence', () => {
    expect(() => normalizeJiraIssue({ ...issue, key: '' }, collectedAt)).toThrow('invalid issue');
  });
});
