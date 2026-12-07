import type { ConfluenceList } from '../types/confluence';
import type { DescriptionText } from '../types/jiraContext';
import type { DecisionCueProvenance, PageCueExtraction } from '../types/drift';

const MAX_MATCH_SNIPPET = 120;
const MAX_LINES_TO_SCAN = 400;

const TITLE_DECISION_PATTERN =
  /\b(adr|decision|rfc|architecture record|design record|requirement(?:s)?|spec(?:ification)?|decision record)\b/i;

const TITLE_SUPERSEDED_PATTERN = /\[?\b(superseded|deprecated|rejected)\b\]?/i;

const DECISION_LABELS = new Set([
  'decision',
  'adr',
  'rfc',
  'requirement',
  'requirements',
  'spec',
  'specification',
  'superseded',
  'deprecated',
  'rejected',
]);

const SUPERSEDED_LABELS = new Set<NonNullable<PageCueExtraction['supersededStatus']>>([
  'superseded',
  'deprecated',
  'rejected',
]);

const CONTENT_DECISION_LINE_PATTERN =
  /^(?:#{1,6}\s+)?(decision|context\s*(?:&|and)\s*decision|accepted\s+approach|requirement(?:s)?|specification|status\s*:)\b/i;

const CONTENT_STATUS_LINE_PATTERN =
  /^(?:#{1,6}\s*)?(?:status|decision\s+status|state)\s*[:-]\s*(superseded|deprecated|rejected)\b/i;

const CONTENT_MARKER_LINE_PATTERN =
  /^(?:#{1,6}\s*)?(?:(superseded)(?:\s+by\b|\s*:)|\[(superseded|deprecated|rejected)\])/i;

function clip(value: string): string {
  const normalized = value.trim().replace(/\s+/g, ' ');
  return normalized.length <= MAX_MATCH_SNIPPET
    ? normalized
    : `${normalized.slice(0, MAX_MATCH_SNIPPET - 1)}…`;
}

/**
 * Extracts bounded, deterministic decision/spec and superseded status cues from already-collected
 * Confluence fields without changing ConfluencePageData.classification.
 */
export function extractPageCues(input: {
  title?: string;
  content?: DescriptionText | { state: 'unavailable'; reason: string };
  labels?: ConfluenceList<string>;
}): PageCueExtraction {
  const cues: DecisionCueProvenance[] = [];
  let supersededStatus: PageCueExtraction['supersededStatus'];
  let isDecisionOrSpec = false;

  if (typeof input.title === 'string' && input.title.trim()) {
    const title = input.title.trim();
    const supersededMatch = TITLE_SUPERSEDED_PATTERN.exec(title);
    const supersededWord = supersededMatch?.[1];
    if (supersededWord) {
      supersededStatus = supersededWord.toLowerCase() as PageCueExtraction['supersededStatus'];
      isDecisionOrSpec = true;
      cues.push({ kind: 'status-marker', matchedText: clip(title), sourceField: 'title' });
    }
    if (TITLE_DECISION_PATTERN.test(title)) {
      isDecisionOrSpec = true;
      cues.push({ kind: 'title-cue', matchedText: clip(title), sourceField: 'title' });
    }
  }

  if (input.labels && (input.labels.state === 'available' || input.labels.state === 'partial')) {
    for (const rawLabel of input.labels.items) {
      const label = rawLabel.trim().toLowerCase();
      if (!label) continue;
      if (SUPERSEDED_LABELS.has(label as NonNullable<PageCueExtraction['supersededStatus']>)) {
        supersededStatus ??= label as NonNullable<PageCueExtraction['supersededStatus']>;
        isDecisionOrSpec = true;
        cues.push({ kind: 'status-marker', matchedText: clip(rawLabel), sourceField: 'labels' });
      } else if (DECISION_LABELS.has(label)) {
        isDecisionOrSpec = true;
        cues.push({ kind: 'label-cue', matchedText: clip(rawLabel), sourceField: 'labels' });
      }
    }
  }

  const content = input.content;
  const contentScanned = Boolean(
    content && (content.state === 'available' || content.state === 'partial'),
  );
  const contentTruncated = Boolean(
    content &&
    content.state === 'partial' &&
    content.reasons.some(
      (reason) =>
        reason === 'character-limit' || reason === 'element-limit' || reason === 'depth-limit',
    ),
  );

  if (content && (content.state === 'available' || content.state === 'partial')) {
    const lines = content.text.split(/\r?\n/).slice(0, MAX_LINES_TO_SCAN);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;

      const statusMatch = CONTENT_STATUS_LINE_PATTERN.exec(line);
      const statusWord = statusMatch?.[1];
      if (statusWord) {
        supersededStatus ??= statusWord.toLowerCase() as PageCueExtraction['supersededStatus'];
        isDecisionOrSpec = true;
        cues.push({ kind: 'status-marker', matchedText: clip(line), sourceField: 'content' });
        continue;
      }

      const markerMatch = CONTENT_MARKER_LINE_PATTERN.exec(line);
      if (markerMatch) {
        const token = (markerMatch[1] ?? markerMatch[2] ?? 'superseded').toLowerCase();
        supersededStatus ??= token as NonNullable<PageCueExtraction['supersededStatus']>;
        isDecisionOrSpec = true;
        cues.push({ kind: 'status-marker', matchedText: clip(line), sourceField: 'content' });
        continue;
      }

      if (CONTENT_DECISION_LINE_PATTERN.test(line)) {
        isDecisionOrSpec = true;
        cues.push({ kind: 'heading-cue', matchedText: clip(line), sourceField: 'content' });
      }
    }
  }

  return {
    isDecisionOrSpec,
    ...(supersededStatus ? { supersededStatus } : {}),
    cues,
    contentScanned,
    contentTruncated,
  };
}
