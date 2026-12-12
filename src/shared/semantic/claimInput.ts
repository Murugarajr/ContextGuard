import type { ConfluenceList, ConfluencePageData, ConfluenceVersion } from '../types/confluence';
import {
  CLAIM_LIMITS,
  type ClaimAcceptanceCriteriaState,
  type ClaimExtractionInput,
  type ClaimInputDisclosure,
  type ClaimInputSegment,
  type ClaimTruncationReason,
} from '../types/semanticClaims';
import { mergeRedactionCounts, sanitizeClaimText, type RedactionCounts } from './redaction';

/** Claim-extraction issue fields, derived server-side with mentions replaced and code omitted. */
export type ClaimIssueFacts = {
  issueId: string;
  issueKey: string;
  issueUrl: string;
  summary: string;
  status: string;
  statusCategory?: string;
  acceptanceCriteria: { state: 'available'; text: string } | { state: 'unavailable' | 'not-found' };
};

export type ClaimInputSource = {
  pageId: string;
  pageUrl: string;
  data: ConfluencePageData;
  labels: ConfluenceList<string>;
  versions: ConfluenceList<ConfluenceVersion>;
  /** Referencing issues in release order; only the first `issuesPerPage` are sent. */
  issues: readonly ClaimIssueFacts[];
  jiraHasMore: boolean;
  jiraDescriptionsPartial: boolean;
};

export type ClaimInputBuild =
  | { state: 'ready'; input: ClaimExtractionInput }
  | { state: 'empty'; reason: 'content-unavailable' | 'no-analyzable-content' };

const clip = (text: string, max: number) =>
  text.length <= max ? text : `${text.slice(0, Math.max(0, max - 1))}…`;

/**
 * Build the allowlisted, sanitised, bounded model input for one page. Pure: no I/O.
 *
 * Sent: title, Page Properties, status macros, labels, headings, unquoted prose lines (already
 * free of blockquotes, code blocks and mentions), and each referencing issue's summary, status and
 * explicit acceptance criteria. Never sent: `content.text`, owner/author IDs, version messages,
 * comments, URLs, or raw ADF.
 */
export function buildClaimInput(source: ClaimInputSource): ClaimInputBuild {
  const metadata = source.data.structuredMetadata;
  const title = source.data.title.state === 'available' ? source.data.title.value : '';
  const version = source.data.version.state === 'available' ? source.data.version.value : 0;
  if (!metadata || version < 1) return { state: 'empty', reason: 'content-unavailable' };

  const redactions: RedactionCounts = {};
  const truncation = new Set<ClaimTruncationReason>();
  if (metadata.truncated) truncation.add('source-metadata-truncated');
  // `content` (flat text) is never sent, so its partial state is irrelevant here: macros alone make
  // it partial. Truncation of what IS sent is carried by `structuredMetadata.truncated`.

  const make = (
    id: string,
    kind: ClaimInputSegment['kind'],
    label: string,
    raw: string,
    max: number = CLAIM_LIMITS.segmentCharacters,
    issueKey?: string,
  ): ClaimInputSegment | undefined => {
    const { text, counts } = sanitizeClaimText(raw);
    mergeRedactionCounts(redactions, counts);
    if (!text) return undefined;
    if (text.length > max) truncation.add('segment-limit');
    return { id, kind, label, text: clip(text, max), ...(issueKey ? { issueKey } : {}) };
  };
  const capped = <T>(items: readonly T[], max: number): readonly T[] => {
    if (items.length > max) truncation.add('segment-limit');
    return items.slice(0, max);
  };
  const defined = (items: (ClaimInputSegment | undefined)[]) =>
    items.filter((item): item is ClaimInputSegment => item !== undefined);

  // Segment ids of headings and Page Properties rows shortened at collection.
  const clippedStructure = new Map<string, ClaimTruncationReason>();
  const clippedHeadings = new Set(metadata.clippedHeadings ?? []);
  const clippedProperties = new Set(metadata.clippedPageProperties ?? []);
  const flagged = (
    segment: ClaimInputSegment | undefined,
    clipped: boolean,
    reason: ClaimTruncationReason,
  ) => {
    if (segment && clipped) clippedStructure.set(segment.id, reason);
    return segment;
  };

  const pageSegments = defined([
    title
      ? make('page.title', 'title', 'Page title', title, CLAIM_LIMITS.titleCharacters)
      : undefined,
    ...capped(metadata.pageProperties, CLAIM_LIMITS.pageProperties).map((row, index) =>
      flagged(
        make(
          `prop:${index + 1}`,
          'property',
          `Page Properties row ${index + 1}`,
          [`${row.key}: ${row.value}`, ...row.statusMacros].join(' '),
        ),
        clippedProperties.has(index),
        'property-limit',
      ),
    ),
    ...capped(metadata.statusMacros, CLAIM_LIMITS.statusMacros).map((macro, index) =>
      make(`status:${index + 1}`, 'status', `Status macro ${index + 1}`, macro.text),
    ),
    ...(source.labels.state === 'available' || source.labels.state === 'partial'
      ? capped(source.labels.items, CLAIM_LIMITS.labels).map((label, index) =>
          make(
            `label:${index + 1}`,
            'label',
            `Label ${index + 1}`,
            label,
            CLAIM_LIMITS.labelCharacters,
          ),
        )
      : []),
    ...capped(metadata.headings, CLAIM_LIMITS.headings).map((heading, index) =>
      flagged(
        make(`h:${index + 1}`, 'heading', `Heading ${index + 1} (H${heading.level})`, heading.text),
        clippedHeadings.has(index),
        'heading-limit',
      ),
    ),
  ]);

  const sentIssues = source.issues.slice(0, CLAIM_LIMITS.issuesPerPage);
  const omittedIssues = Math.max(0, source.issues.length - sentIssues.length);
  if (omittedIssues > 0) truncation.add('issue-limit');
  const issueGroups = sentIssues.map((issue) => {
    const key = issue.issueKey;
    const status = [issue.status, issue.statusCategory ? `(${issue.statusCategory})` : '']
      .filter(Boolean)
      .join(' ');
    const segments = defined([
      make(
        `jira:${key}:summary`,
        'jira-summary',
        `${key} summary`,
        issue.summary,
        CLAIM_LIMITS.summaryCharacters,
        key,
      ),
      make(
        `jira:${key}:status`,
        'jira-status',
        `${key} status`,
        status,
        CLAIM_LIMITS.summaryCharacters,
        key,
      ),
    ]);
    const ac =
      issue.acceptanceCriteria.state === 'available'
        ? make(
            `jira:${key}:ac`,
            'jira-ac',
            `${key} acceptance criteria`,
            issue.acceptanceCriteria.text,
            CLAIM_LIMITS.acceptanceCriteriaCharacters,
            key,
          )
        : undefined;
    const acState: ClaimAcceptanceCriteriaState =
      issue.acceptanceCriteria.state === 'available'
        ? ac
          ? 'sent'
          : 'not-found'
        : issue.acceptanceCriteria.state;
    const group: {
      key: string;
      segments: ClaimInputSegment[];
      ac: ClaimInputSegment | undefined;
      acState: ClaimAcceptanceCriteriaState;
    } = { key, segments, ac, acState };
    return group;
  });

  const prose: ClaimInputSegment[] = [];
  let proseCharacters = 0;
  const lines = capped(metadata.proseLines, CLAIM_LIMITS.proseLines);
  const clipped = new Set(metadata.clippedProseLines ?? []);
  const clippedSent = new Set<number>();
  for (const [index, line] of lines.entries()) {
    const segment = make(`p:${index + 1}`, 'prose', `Paragraph line ${index + 1}`, line);
    if (!segment) continue;
    if (proseCharacters + segment.text.length > CLAIM_LIMITS.proseCharacters) {
      truncation.add('prose-budget');
      break;
    }
    prose.push(segment);
    proseCharacters += segment.text.length;
    if (clipped.has(index)) clippedSent.add(prose.length - 1);
  }

  // Fixed trim order when over the total budget: prose from the end, then acceptance criteria
  // from the last issue backwards, then whole issues from the end.
  const size = () =>
    [
      ...pageSegments,
      ...prose,
      ...issueGroups.flatMap((g) => [...g.segments, ...(g.ac ? [g.ac] : [])]),
    ].reduce((total, segment) => total + segment.text.length, 0);
  let dropped = 0;
  while (size() > CLAIM_LIMITS.inputCharacters) {
    truncation.add('input-budget');
    dropped++;
    if (prose.length > 0) {
      prose.pop();
      continue;
    }
    const withAc = [...issueGroups].reverse().find((group) => group.ac);
    if (withAc) {
      withAc.ac = undefined;
      withAc.acState = 'dropped';
      continue;
    }
    if (issueGroups.length > 0) {
      const removed = issueGroups.pop()!;
      dropped += removed.segments.length - 1;
      continue;
    }
    // Page structure alone exceeds the budget: drop the last structured segment.
    pageSegments.pop();
  }

  // Only lines that are actually sent count: a clipped line later dropped by a budget is already
  // disclosed by that budget's reason.
  if ([...clippedSent].some((position) => position < prose.length))
    truncation.add('prose-line-limit');
  for (const segment of pageSegments) {
    const reason = clippedStructure.get(segment.id);
    if (reason) truncation.add(reason);
  }

  const issueSegments = issueGroups.flatMap((group) => [
    ...group.segments,
    ...(group.ac ? [group.ac] : []),
  ]);
  // A title or labels alone are too little to extract claims from: require page body structure.
  const analyzable = [...pageSegments, ...prose].some(
    (segment) => segment.kind !== 'label' && segment.kind !== 'title',
  );
  if (!analyzable) return { state: 'empty', reason: 'no-analyzable-content' };

  const segments = [...pageSegments, ...prose, ...issueSegments];
  const disclosure: ClaimInputDisclosure = {
    segmentCount: segments.length,
    characters: segments.reduce((total, segment) => total + segment.text.length, 0),
    truncated: truncation.size > 0,
    truncationReasons: [...truncation],
    droppedSegments: dropped,
    redactions,
    issues: [
      ...issueGroups.map((group) => ({ issueKey: group.key, acceptanceCriteria: group.acState })),
      ...sentIssues
        .slice(issueGroups.length)
        .map((issue) => ({ issueKey: issue.issueKey, acceptanceCriteria: 'dropped' as const })),
    ],
    omittedIssues,
    labels:
      source.labels.state === 'available' || source.labels.state === 'partial'
        ? 'sent'
        : 'unavailable',
    versionHistory: versionHistory(source.versions),
    jiraHasMore: source.jiraHasMore,
    jiraDescriptionsPartial: source.jiraDescriptionsPartial,
  };
  return {
    state: 'ready',
    input: {
      pageId: source.pageId,
      pageVersion: version,
      pageTitle: title,
      pageUrl: source.pageUrl,
      ...(source.data.modifiedAt.state === 'available'
        ? { modifiedAt: source.data.modifiedAt.value }
        : {}),
      segments,
      disclosure,
    },
  };
}

function versionHistory(
  versions: ConfluenceList<ConfluenceVersion>,
): ClaimInputDisclosure['versionHistory'] {
  if (versions.state === 'available' && versions.coverage.hasMore === false) return 'complete';
  if (versions.state === 'available' || versions.state === 'partial') return 'partial';
  return 'unavailable';
}
