import type { ContextField } from './release';

/** A bounded observation, never an inventory of all work or participants. */
export type EvidenceItems<T> =
  | {
      state: 'available' | 'partial';
      items: T[];
      omitted: number;
      reasons: string[];
    }
  | { state: 'unavailable'; reason: 'missing' | 'malformed' };

export type JiraPerson = {
  accountId?: string;
  displayName?: string;
  active?: boolean;
};

export type JiraObject = { id: string; key: string; summary?: string };
export type JiraIssueLink = {
  id: string;
  direction: 'inward' | 'outward';
  type: { id: string; name: string; inward: string; outward: string };
  relationship: string;
  target: JiraObject;
  /** The linked issue's status as Jira returned it with the link. Absent if Jira did not. */
  targetStatus?: { name?: string; categoryKey: string };
  basis: 'jira-issue-link';
};
export type JiraFixVersion = {
  id: string;
  name: string;
  released?: boolean;
  archived?: boolean;
};

export type DescriptionText =
  | { state: 'unavailable'; reason: 'missing' | 'malformed' }
  | { state: 'available' | 'partial'; text: string; reasons: string[] };

export type AcceptanceCriteria =
  | {
      state: 'unavailable';
      reason: 'missing-description' | 'malformed-description' | 'partial-description';
    }
  | { state: 'not-found-in-description'; basis: 'explicit-description-heading' }
  | { state: 'available'; text: string; basis: 'explicit-description-heading' };

export type JiraComment = {
  id: string;
  author: ContextField<JiraPerson | null>;
  body: DescriptionText;
  created?: string;
  updated?: string;
};

export type JiraComments = {
  evidence: EvidenceItems<JiraComment>;
  /** Jira's reported count is only the invoking user's visible comment count. */
  startAt?: number;
  total?: number;
  hasMore?: boolean;
};

export type JiraIssueContext = {
  reporter: ContextField<JiraPerson | null>;
  assignee: ContextField<JiraPerson | null>;
  participants: EvidenceItems<JiraPerson>;
  participantBasis: 'returned-assignee-reporter-comment-authors';
  links: EvidenceItems<JiraIssueLink>;
  parent: ContextField<JiraObject | null>;
  children: EvidenceItems<JiraObject>;
  fixVersions: EvidenceItems<JiraFixVersion>;
  description: DescriptionText;
  acceptanceCriteria: AcceptanceCriteria;
  comments: JiraComments;
  recentActivity: ContextField<{ updatedAt: string }>;
  evidence: { issueKey: string; url: string; collectedAt: string };
};
