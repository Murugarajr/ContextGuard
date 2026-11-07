import { describe, expect, it } from 'vitest';
import { normalizeJiraContext } from '../../src/backend/collectors/jira.issueContext';
import {
  extractAcceptanceCriteria,
  extractJiraText,
  TEXT_LIMITS,
} from '../../src/shared/context/adfText';

const collectedAt = '2026-11-07T12:00:00.000Z';
const doc = (...content: unknown[]) => ({ type: 'doc', version: 1, content });
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const heading = (text: string, level = 2) => ({
  type: 'heading',
  attrs: { level },
  content: [{ type: 'text', text }],
});
const person = {
  accountId: 'account-1',
  displayName: 'Fixture Person',
  emailAddress: 'not-returned@example.invalid',
};
const linked = { id: '200', key: 'OTHER-1', fields: { summary: 'Linked fixture' } };
const type = { id: '10', name: 'Custom link', inward: 'receives from', outward: 'supplies to' };
const outward = { id: '30', type, outwardIssue: linked };
const normalize = (fields: Record<string, unknown>) =>
  normalizeJiraContext(fields, 'PAY-1', collectedAt);

describe('extended Jira evidence', () => {
  it('shares a bounded text budget across comments and discloses later truncated bodies', () => {
    const result = normalize({
      comment: {
        startAt: 0,
        total: 3,
        comments: [
          { id: '1', author: person, body: doc(paragraph('a'.repeat(15000))) },
          { id: '2', author: person, body: doc(paragraph('b'.repeat(15000))) },
          { id: '3', author: person, body: doc(paragraph('last')) },
        ],
      },
    });
    expect(result.comments.evidence.state).toBe('partial');
    if (result.comments.evidence.state === 'unavailable')
      throw new Error('Expected partial fixture data');
    const bodies = result.comments.evidence.items.map((comment) => comment.body);
    const length = bodies.reduce(
      (total, body) => total + (body.state === 'unavailable' ? 0 : body.text.length),
      0,
    );
    expect(length).toBe(TEXT_LIMITS.characters);
    expect(bodies[1]).toMatchObject({ state: 'partial', reasons: ['character-limit'] });
    expect(bodies[2]).toMatchObject({ state: 'partial', text: '', reasons: ['character-limit'] });
  });
  it('keeps invalid activity dates unavailable while supporting Jira timezone offsets', () => {
    for (const updated of [
      '2026-02-30T12:00:00.000Z',
      '2026-11-07T25:00:00Z',
      '2026-11-07T12:00:00',
      'not a date',
    ]) {
      expect(normalize({ updated }).recentActivity).toEqual({
        state: 'unavailable',
        reason: 'malformed',
      });
    }
    expect(normalize({ updated: '2026-11-07T12:00:00.000+0000' }).recentActivity).toEqual({
      state: 'available',
      value: { updatedAt: '2026-11-07T12:00:00.000+0000' },
    });
  });
  it('preserves link labels/direction and source evidence without classifying a dependency', () => {
    const result = normalize({
      issuelinks: [outward, { id: '31', type, inwardIssue: linked }, outward],
    });
    expect(result.links).toEqual({
      state: 'available',
      items: [
        {
          id: '30',
          direction: 'outward',
          type,
          relationship: 'supplies to',
          target: { id: '200', key: 'OTHER-1', summary: 'Linked fixture' },
          basis: 'jira-issue-link',
        },
        {
          id: '31',
          direction: 'inward',
          type,
          relationship: 'receives from',
          target: { id: '200', key: 'OTHER-1', summary: 'Linked fixture' },
          basis: 'jira-issue-link',
        },
      ],
      omitted: 0,
      reasons: [],
    });
    expect(result.links).not.toHaveProperty('ready');
    expect(result.evidence).toEqual({ issueKey: 'PAY-1', url: '/browse/PAY-1', collectedAt });
  });

  it('keeps valid items and explicitly marks malformed or ambiguous link evidence partial', () => {
    const result = normalize({
      issuelinks: [outward, {}, { ...outward, inwardIssue: linked }, { ...outward, type: {} }],
    });
    expect(result.links).toMatchObject({
      state: 'partial',
      items: [{ id: '30' }],
      omitted: 3,
      reasons: ['malformed-item'],
    });
    expect(normalize({ issuelinks: [{}] }).links).toMatchObject({
      state: 'partial',
      items: [],
      omitted: 1,
    });
  });

  it('distinguishes explicit empty arrays/null people or parent from missing and malformed fields', () => {
    const result = normalize({
      issuelinks: [],
      subtasks: [],
      fixVersions: [],
      reporter: null,
      assignee: null,
      parent: null,
      comment: { comments: [], total: 0, startAt: 0 },
      description: null,
    });
    for (const field of [result.links, result.children, result.fixVersions])
      expect(field).toMatchObject({ state: 'available', items: [] });
    expect(result.parent).toEqual({ state: 'available', value: null });
    expect(result.reporter).toEqual({ state: 'available', value: null });
    expect(result.description).toEqual({ state: 'available', text: '', reasons: [] });
    expect(result.comments).toMatchObject({
      evidence: { state: 'available', items: [] },
      hasMore: false,
      total: 0,
    });
    expect(result.participants).toMatchObject({ state: 'available', items: [] });
    const missing = normalize({});
    for (const field of [
      missing.links,
      missing.children,
      missing.fixVersions,
      missing.reporter,
      missing.parent,
    ])
      expect(field).toEqual({ state: 'unavailable', reason: 'missing' });
    const malformed = normalize({
      issuelinks: null,
      subtasks: {},
      fixVersions: 'empty',
      reporter: {},
      parent: false,
      description: 'text',
    });
    for (const field of [
      malformed.links,
      malformed.children,
      malformed.fixVersions,
      malformed.reporter,
      malformed.parent,
      malformed.description,
    ])
      expect(field).toEqual({ state: 'unavailable', reason: 'malformed' });
  });

  it('normalizes identity, participants, relationship objects and version states without returning private fields', () => {
    const result = normalize({
      reporter: person,
      assignee: person,
      parent: linked,
      subtasks: [linked, linked],
      fixVersions: [{ id: '10000', name: 'Atlas Payments v4.2', released: false }],
      updated: collectedAt,
      comment: {
        startAt: 0,
        total: 1,
        comments: [
          {
            id: '50',
            author: person,
            body: doc(paragraph('Observed comment')),
            created: collectedAt,
            updated: collectedAt,
          },
        ],
      },
    });
    expect(result.reporter).toMatchObject({
      state: 'available',
      value: { accountId: 'account-1', displayName: 'Fixture Person' },
    });
    expect(JSON.stringify(result)).not.toContain('emailAddress');
    expect(result.participants).toMatchObject({
      state: 'available',
      items: [{ accountId: 'account-1' }],
    });
    expect(result.parent).toMatchObject({
      state: 'available',
      value: { id: '200', key: 'OTHER-1', summary: 'Linked fixture' },
    });
    expect(result.children).toMatchObject({
      state: 'available',
      items: [{ id: '200', key: 'OTHER-1' }],
    });
    expect(result.fixVersions).toMatchObject({
      state: 'available',
      items: [{ id: '10000', name: 'Atlas Payments v4.2', released: false }],
    });
    expect(result.recentActivity).toEqual({
      state: 'available',
      value: { updatedAt: collectedAt },
    });
    expect(result.comments.evidence).toMatchObject({
      state: 'available',
      items: [{ id: '50', body: { state: 'available', text: 'Observed comment' } }],
    });
  });

  it('does not merge different people solely by display name', () => {
    expect(
      normalize({ reporter: { displayName: 'Same Name' }, assignee: { displayName: 'Same Name' } })
        .participants,
    ).toMatchObject({ items: [{ displayName: 'Same Name' }, { displayName: 'Same Name' }] });
  });

  it('exposes limited or unknown comment coverage and unavailable bodies/authors as partial', () => {
    const nullBody = normalize({
      comment: { startAt: 0, total: 1, comments: [{ id: '1', author: person, body: null }] },
    });
    expect(nullBody.comments.evidence).toMatchObject({
      state: 'partial',
      items: [{ body: { state: 'unavailable', reason: 'malformed' } }],
    });
    const result = normalize({
      comment: {
        startAt: 0,
        total: 3,
        comments: [{ id: '1', body: doc(paragraph('Only first')) }],
      },
    });
    expect(result.comments).toMatchObject({
      total: 3,
      hasMore: true,
      evidence: {
        state: 'partial',
        reasons: expect.arrayContaining([
          'comment-pages-not-collected',
          'comment-evidence-unavailable',
        ]),
      },
    });
    expect(result.participants.state).toBe('partial');
    expect(normalize({ comment: { comments: [] } }).comments).toMatchObject({
      evidence: { state: 'partial', reasons: ['comment-coverage-unavailable'] },
      hasMore: undefined,
    });
    expect(
      normalize({ comment: { startAt: 0, total: 0, comments: [{ id: '1' }] } }).comments,
    ).toMatchObject({ evidence: { state: 'partial' }, hasMore: undefined });
    expect(
      normalize({ comment: { startAt: 1, total: 1, comments: [] } }).comments.evidence,
    ).toMatchObject({ state: 'partial', reasons: ['comment-pages-not-collected'] });
  });

  it('bounds returned list inspection instead of silently claiming complete evidence', () => {
    const result = normalize({
      subtasks: Array.from({ length: 105 }, (_, i) => ({ id: String(i + 1), key: `PAY-${i + 1}` })),
    });
    expect(result.children).toMatchObject({
      state: 'partial',
      omitted: 5,
      reasons: ['item-limit'],
    });
    if (result.children.state !== 'unavailable') expect(result.children.items).toHaveLength(100);
  });
});

describe('description text and explicit acceptance section', () => {
  it('collects only an explicit heading section up to a peer heading, including nested paragraphs', () => {
    const description = doc(
      paragraph('Introduction is not criteria'),
      heading('Acceptance criteria'),
      paragraph('Refunds require validation'),
      heading('Details', 3),
      paragraph('Nested criterion'),
      heading('Implementation'),
      paragraph('Not criteria'),
    );
    const result = normalize({ description });
    expect(result.acceptanceCriteria).toEqual({
      state: 'available',
      text: 'Refunds require validation\nDetails\nNested criterion',
      basis: 'explicit-description-heading',
    });
    expect(result.description).toMatchObject({ state: 'available' });
    expect(
      normalize({ description: doc(paragraph('Acceptance criteria: prose alone')) })
        .acceptanceCriteria,
    ).toMatchObject({ state: 'not-found-in-description' });
  });

  it('distinguishes an empty explicit section from no section, unavailable or partial descriptions', () => {
    expect(
      normalize({ description: doc(heading('Acceptance criteria')) }).acceptanceCriteria,
    ).toEqual({ state: 'available', text: '', basis: 'explicit-description-heading' });
    expect(normalize({ description: null }).acceptanceCriteria.state).toBe(
      'not-found-in-description',
    );
    expect(normalize({}).acceptanceCriteria).toEqual({
      state: 'unavailable',
      reason: 'missing-description',
    });
    expect(normalize({ description: 'broken' }).acceptanceCriteria).toEqual({
      state: 'unavailable',
      reason: 'malformed-description',
    });
    expect(
      normalize({
        description: doc(
          { type: 'unsupported' },
          heading('Acceptance criteria'),
          paragraph('Known fragment'),
        ),
      }).acceptanceCriteria,
    ).toEqual({ state: 'unavailable', reason: 'partial-description' });
  });

  it('marks unsupported or malformed fragments partial, ignores formatting marks and renders text only', () => {
    const result = extractJiraText(
      doc(
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: '<script>not executed</script>',
              marks: [{ type: 'link', attrs: { href: 'https://example.invalid' } }],
            },
          ],
        },
        {},
        { type: 'media' },
      ),
    );
    expect(result).toMatchObject({
      state: 'partial',
      text: '<script>not executed</script>',
      reasons: ['malformed-fragment', 'unsupported-node'],
    });
    expect(extractJiraText(doc({ type: 'paragraph' }))).toEqual({
      state: 'available',
      text: '',
      reasons: [],
    });
    expect(extractJiraText(doc(heading('Acceptance criteria', 0))).state).toBe('partial');
  });

  it('bounds text, element and nesting traversal, never converting truncation into known absent criteria', () => {
    expect(extractJiraText(doc(paragraph('a'.repeat(TEXT_LIMITS.characters + 1))))).toMatchObject({
      state: 'partial',
      reasons: ['character-limit'],
    });
    const many = doc(...Array.from({ length: 1001 }, () => paragraph('x')));
    const text = extractJiraText(many);
    expect(text.state).toBe('partial');
    expect(extractAcceptanceCriteria(many, text)).toEqual({
      state: 'unavailable',
      reason: 'partial-description',
    });
    let nested: unknown = paragraph('deep');
    for (let i = 0; i < 30; i++) nested = { type: 'blockquote', content: [nested] };
    expect(extractJiraText(doc(nested))).toMatchObject({
      state: 'partial',
      reasons: ['depth-limit'],
    });
  });
});
