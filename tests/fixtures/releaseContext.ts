import type { ReleaseIssue, ReleaseIssuesPage } from '../../src/shared/types/release';

export const blockerIssue: ReleaseIssue = {
  id: '101',
  key: 'PAY-1',
  summary: 'Implement instant refund validation',
  status: 'To Do',
  statusCategory: 'new',
  type: 'Task',
  assignee: 'Fixture Owner',
  url: '/browse/PAY-1',
  labels: { state: 'available', value: ['release-blocker'] },
  resolution: { state: 'available', value: null },
  descriptionReferences: { state: 'unavailable', reason: 'missing' },
  evidence: { source: 'jira', type: 'jira-issue', objectKey: 'PAY-1', url: '/browse/PAY-1' },
  collectedAt: '2026-11-04T12:00:00.000Z',
};

export const blockerContext: ReleaseIssuesPage = {
  release: { kind: 'version', id: '10000', title: 'Atlas Payments v4.2', status: 'Unreleased' },
  issues: [blockerIssue],
  collectedAt: blockerIssue.collectedAt,
  coverage: {
    scope: 'visible-issues-in-selected-release',
    startedFromFirstPage: true,
    pagesRetrieved: 1,
    uniqueIssuesLoaded: 1,
    hasMore: false,
    firstCollectedAt: blockerIssue.collectedAt,
    lastCollectedAt: blockerIssue.collectedAt,
  },
};
