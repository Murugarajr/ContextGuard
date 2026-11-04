/** Phase 1 transport types. The multi-source ReleaseContext is introduced in Phase 2. */
export type ReleaseKind = 'version' | 'epic';

export type ReleaseSelection = { kind: ReleaseKind; id: string };

export type ReleaseOption = ReleaseSelection & {
  title: string;
  status: string;
  dueDate?: string;
};

export type ReleaseIssue = {
  id: string;
  key: string;
  summary: string;
  status: string;
  statusCategory: string;
  type: string;
  assignee: string | null;
  updatedAt: string;
  url: string;
};

export type ReleaseOptionsPage = {
  releases: ReleaseOption[];
  versionStartAt?: number;
  epicNextPageToken?: string;
};

export type ReleaseIssuesPage = {
  release: ReleaseOption;
  issues: ReleaseIssue[];
  nextPageToken?: string;
  collectedAt: string;
};
