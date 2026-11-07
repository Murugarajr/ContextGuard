export type EvidenceLink = {
  id: string;
  source: 'jira' | 'confluence' | 'bitbucket' | 'teamwork-graph';
  type:
    | 'jira-issue'
    | 'confluence-page'
    | 'pull-request'
    | 'person'
    | 'dependency'
    | 'graph-relationship';
  label: string;
  objectKey?: string;
  url?: string;
  collectedAt: string;
  sourceVersion?: number;
};
