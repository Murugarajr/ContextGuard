export type JiraIssueData = {
  id: string;
  key: string;
  fields: {
    summary?: string;
    status?: { name: string; statusCategory?: { key: string } };
    issuetype?: { id: string; name: string; hierarchyLevel?: number };
    project?: { id: string };
    assignee?: unknown;
    updated?: string;
    /** Jira JSON is untrusted; normalize before exposing field knowledge. */
    labels?: unknown;
    resolution?: unknown;
    description?: unknown;
    reporter?: unknown;
    issuelinks?: unknown;
    parent?: unknown;
    subtasks?: unknown;
    fixVersions?: unknown;
    comment?: unknown;
  };
};

export type JiraVersion = {
  id: string;
  name: string;
  projectId: number;
  archived?: boolean;
  released?: boolean;
  releaseDate?: string;
};

export type SearchPage = { issues: JiraIssueData[]; isLast?: boolean; nextPageToken?: string };

/** Transport boundary makes user permission and pagination behavior testable without Forge. */
export interface JiraReader {
  project(id: string): Promise<{ id: string; key: string; name?: string; self?: string }>;
  /** First page of projects whose key or name contains the text, visible to the invoking user. */
  searchProjects(text: string): Promise<{
    values: { id: string; key: string; name: string }[];
    isLast?: boolean;
  }>;
  /** Jira instance metadata; untrusted until validated by trustedSiteOrigin. */
  serverInfo(): Promise<unknown>;
  permissions(
    id: string,
  ): Promise<{ permissions: { BROWSE_PROJECTS?: { havePermission: boolean } } }>;
  issueTypes(id: string): Promise<{ id: string; name: string; hierarchyLevel?: number }[]>;
  versions(
    id: string,
    startAt: number,
  ): Promise<{ values: JiraVersion[]; isLast: boolean; startAt: number }>;
  version(id: string): Promise<JiraVersion>;
  issue(id: string): Promise<JiraIssueData>;
  search(jql: string, nextPageToken?: string): Promise<SearchPage>;
  /** One page of an ID-only search (at most 100 issues per request) used to re-check snapshot
   * visibility. `nextPageToken`, when given, is sent back exactly as Jira returned it. */
  searchIds(jql: string, nextPageToken?: string): Promise<IdSearchPage>;
}

/** Raw page as Jira returns it. Nothing here is trusted until the collector validates it. */
export type IdSearchPage = {
  issues: { id: string }[];
  isLast?: boolean;
  nextPageToken?: string | null;
};
