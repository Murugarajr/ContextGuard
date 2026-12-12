/** Demo data: a labelled, fictional release the user can create in one project after confirming. */

export type DemoSpace = { id: string; name: string };

export type DemoBlockedReason =
  | 'no-release-permission'
  | 'no-issue-permission'
  | 'no-link-permission'
  | 'no-blocks-link'
  | 'releases-off'
  | 'unsuitable-issue-types'
  | 'site-unavailable';

export type DemoCheck =
  | {
      state: 'ready';
      project: { key: string; name: string };
      issueType: string;
      spaces: DemoSpace[];
      /** True when the site has more spaces than were listed. */
      moreSpaces: boolean;
      confluence: 'available' | 'not-connected' | 'unavailable';
    }
  | { state: 'exists'; releaseId: string }
  /** `fields` names what stops issue creation, for `unsuitable-issue-types` only. */
  | { state: 'blocked'; reason: DemoBlockedReason; fields?: string[] };

export type DemoItem = { kind: 'release' | 'page' | 'issue'; label: string; url: string };

export type DemoStep = 'page' | 'release' | 'issue' | 'link';

/** `uncertain` means the request may have succeeded, so it must never be repeated blindly. */
export type DemoFailureReason = 'denied' | 'rejected' | 'rate-limited' | 'uncertain';

export type DemoResult =
  | { state: 'created'; releaseId: string; items: DemoItem[]; withPage: boolean }
  | { state: 'stopped'; step: DemoStep; reason: DemoFailureReason; items: DemoItem[] }
  | Exclude<DemoCheck, { state: 'ready' }>;
