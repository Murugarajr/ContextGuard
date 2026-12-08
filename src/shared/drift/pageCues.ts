import type { ConfluenceList, ConfluenceStructuredMetadata } from '../types/confluence';
import type {
  DecisionCueProvenance,
  PageClassificationBasis,
  PageCueExtraction,
} from '../types/drift';
import type { DescriptionText } from '../types/jiraContext';

const MAX_MATCH_SNIPPET = 80;
const MAX_LINES_TO_SCAN = 400;

const TITLE_DECISION_PATTERN =
  /^(?:\[?\s*(?:ADR|RFC)[-\s#:]*\d*\b|\[(?:Decision|Architecture Decision)\]|(?:Architecture|Design|Technical)?\s*Decision\s+Record\b(?:\s*[:\-—]|$)|Decision\s*[:\-—])|\b(?:ADR|RFC|Decision\s+Record)\s*$/i;

const TITLE_REQUIREMENT_PATTERN =
  /^(?:\[?\s*PRD[-\s#:]*\d*\b|\[(?:Requirement(?:s)?|Spec(?:ification)?)\]|(?:Product|Functional|Non-Functional|Technical|System)?\s*(?:Requirements?(?:\s+Document|\s+Specification)?|Specification)\s*[:\-—])|\b(?:PRD|(?:Technical|Functional|Product|API|Payment|System)\s+(?:Spec(?:ification)?|Requirements?)|Requirements?\s+Specification)\s*$/i;

const TITLE_EXPLICIT_STATUS_TAG_PATTERN =
  /^\s*\[(superseded|deprecated|rejected)\]|\[\s*(superseded|deprecated|rejected)\s*\]\s*$|\(\s*(superseded|deprecated|rejected)\s*\)\s*$|^(superseded|deprecated|rejected)\s*[:\-—]/i;

const DECISION_LABELS = new Set([
  'decision',
  'decision-record',
  'architecture-decision',
  'design-decision',
  'adr',
  'rfc',
]);

const REQUIREMENT_LABELS = new Set([
  'prd',
  'requirement',
  'requirements',
  'spec',
  'specification',
  'technical-spec',
  'functional-spec',
]);

const SUPERSEDED_LABELS = new Set<NonNullable<PageCueExtraction['supersededStatus']>>([
  'superseded',
  'deprecated',
  'rejected',
]);

const DECISION_HEADING_PATTERN =
  /^(?:(?:architecture|design|technical)\s+decision(?:\s+record|\s+outcome)?|decision(?:\s+record|\s+outcome|\s+status)?|context\s*(?:&|and)\s*decision|accepted\s+approach|adr(?:\s+status)?)(?:\s*[:-].*)?$/i;

const REQUIREMENT_HEADING_PATTERN =
  /^(?:(?:product|functional|non-functional|technical|api|system)\s+)?(?:requirements?(?:\s+specification)?|specification)(?:\s*[:-].*)?$/i;

const STATUS_PROPERTY_KEYS = new Set([
  'status',
  'decision status',
  'adr status',
  'rfc status',
  'spec status',
  'requirement status',
  'lifecycle',
  'state',
]);

const TYPE_PROPERTY_KEYS = new Set([
  'type',
  'document type',
  'doc type',
  'record type',
  'category',
  'classification',
]);

const ACTIVE_LIFECYCLE_STATUS_PATTERN =
  /^(?:accepted|approved|active|current|published|final|adopted|implemented)\b/i;

const PROPERTY_DECISION_TYPE_PATTERN =
  /^(?:adr|rfc|decision(?:\s+record)?|architecture\s+decision(?:\s+record)?|design\s+decision(?:\s+record)?)$/i;

const PROPERTY_REQUIREMENT_TYPE_PATTERN =
  /^(?:prd|requirement(?:s)?(?:\s+document|\s+spec(?:ification)?)?|spec(?:ification)?|technical\s+spec(?:ification)?|functional\s+spec(?:ification)?)$/i;

const STRUCTURED_STATUS_TOKEN_PATTERN =
  /^(?:status\s*[:-]\s*)?(superseded|deprecated|rejected)(?:\s+by\b\s+([A-Za-z0-9_.:/-]{1,32}(?:\s+[A-Za-z0-9_.:/-]{1,32}){0,2}))?(?:[.;,\s]|$)/i;

const FALLBACK_STATUS_KV_PATTERN =
  /^(?:#{1,6}\s*)?(?:status|decision\s+status|adr\s+status|rfc\s+status|spec\s+status|requirement\s+status|lifecycle|state)\s*[:-]\s*(superseded|deprecated|rejected)(?:\s+by\b\s+([A-Za-z0-9_.:/-]{1,32}(?:\s+[A-Za-z0-9_.:/-]{1,32}){0,2}))?(?:[.;,\s]|$)/i;

const FALLBACK_BRACKET_STATUS_PATTERN = /^(?:#{1,6}\s*)?\[(superseded|deprecated|rejected)\]/i;

const FALLBACK_DIRECTIVE_STATUS_PATTERN =
  /^(?:#{1,6}\s*)?(?:(superseded)\s+by\b\s+([A-Za-z0-9_.:/-]{1,32}(?:\s+[A-Za-z0-9_.:/-]{1,32}){0,2})|(superseded|deprecated|rejected)\s*:)/i;

const MARKDOWN_HEADING_PATTERN = /^#{1,6}\s+(.+)$/;

const HISTORICAL_OR_QUOTED_PREFIX =
  /^(?:>|quote|quoted|citation|excerpt|historical|history|note|example|background|previous(?:ly)?|formerly|originally|draft\s+example|sample)\b(?:\s*[:\-—]|$)/i;

const NEGATED_STATUS_PATTERN =
  /\b(?:not|no\s+longer|never|neither|nor|unless|if|whether|avoid|avoiding|wasn't|isn't|aren't|won't|weren't|without\s+being|reverted\s+from)\s+(?:be(?:ing)?\s+|marked\s+(?:as\s+)?)?(?:superseded|deprecated|rejected)\b/i;

const VERSION_COMMENT_STATUS_PATTERN =
  /(?:^\s*\[(superseded|deprecated|rejected)\]|^\s*(superseded)\s+by\b|^\s*(superseded|deprecated|rejected)\s*:|\b(?:status|marked(?:\s+as)?|changed\s+(?:status\s+)?to)\s*[:=-]?\s*(superseded|deprecated|rejected)\b)/i;

function clip(value: string, maxLength = MAX_MATCH_SNIPPET): string {
  const normalized = value.trim().replace(/\s+/g, ' ');
  return normalized.length <= maxLength
    ? normalized
    : `${normalized.slice(0, Math.max(0, maxLength - 1))}…`;
}

function isQuotedOrNegated(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('>')) return true;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('“') && trimmed.endsWith('”')) ||
    (trimmed.startsWith('`') && trimmed.endsWith('`'))
  ) {
    return true;
  }
  if (HISTORICAL_OR_QUOTED_PREFIX.test(trimmed)) return true;
  if (NEGATED_STATUS_PATTERN.test(trimmed)) return true;
  return false;
}

function parseSupersededFromValue(
  rawValue: string,
  pattern: RegExp,
): { status: NonNullable<PageCueExtraction['supersededStatus']>; ref?: string } | undefined {
  if (isQuotedOrNegated(rawValue)) return undefined;
  const match = pattern.exec(rawValue.trim());
  if (!match) return undefined;
  const token = (match[1] ?? match[3])?.toLowerCase();
  if (token !== 'superseded' && token !== 'deprecated' && token !== 'rejected') return undefined;
  const ref = match[2]?.trim();
  return { status: token, ...(ref ? { ref } : {}) };
}

function formatStatusMatch(
  prefix: string,
  parsed: { status: NonNullable<PageCueExtraction['supersededStatus']>; ref?: string },
): string {
  const label = parsed.status.charAt(0).toUpperCase() + parsed.status.slice(1);
  return clip(parsed.ref ? `${prefix}${label} by ${parsed.ref}` : `${prefix}${label}`);
}

/**
 * Extracts bounded, sanitized status markers from Confluence version messages without retaining
 * arbitrary comments or user identities.
 */
export function parseVersionStatusCue(
  message: unknown,
): { status: NonNullable<PageCueExtraction['supersededStatus']>; matchedText: string } | undefined {
  if (typeof message !== 'string') return undefined;
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 500 || isQuotedOrNegated(trimmed)) return undefined;
  const match = VERSION_COMMENT_STATUS_PATTERN.exec(trimmed);
  if (!match) return undefined;
  const token = (match[1] ?? match[2] ?? match[3] ?? match[4])?.toLowerCase();
  if (token !== 'superseded' && token !== 'deprecated' && token !== 'rejected') return undefined;
  const label = token.charAt(0).toUpperCase() + token.slice(1);
  return {
    status: token,
    matchedText: `Version note: ${label}`,
  };
}

/**
 * Extracts bounded, deterministic decision/spec and lifecycle status cues from already-collected
 * Confluence metadata, page properties, status macros, headings, labels, and fallback text
 * while keeping ConfluencePageData.classification strictly 'unverified'.
 */
export function extractPageCues(input: {
  title?: string;
  version?: number;
  content?: DescriptionText | { state: 'unavailable'; reason: string };
  labels?: ConfluenceList<string>;
  structuredMetadata?: ConfluenceStructuredMetadata;
}): PageCueExtraction {
  const cues: DecisionCueProvenance[] = [];
  let supersededStatus: PageCueExtraction['supersededStatus'];
  let classificationBasis: PageClassificationBasis = 'unclassified';
  let hasStructuredActiveStatus = false;

  const pageVersion =
    typeof input.version === 'number' && Number.isSafeInteger(input.version) && input.version > 0
      ? input.version
      : undefined;

  const withVersion = (cue: Omit<DecisionCueProvenance, 'pageVersion'>): DecisionCueProvenance => ({
    ...cue,
    ...(pageVersion !== undefined ? { pageVersion } : {}),
  });

  const setClassification = (basis: Exclude<PageClassificationBasis, 'unclassified'>) => {
    if (classificationBasis === 'unclassified') {
      classificationBasis = basis;
    } else if (classificationBasis === 'requirement' && basis === 'decision') {
      classificationBasis = 'decision';
    }
  };

  // 1. Prefer structured Confluence Page Properties / tables when available.
  const meta = input.structuredMetadata;
  if (meta) {
    for (const prop of meta.pageProperties) {
      const normalizedKey = prop.key
        .trim()
        .toLowerCase()
        .replace(/[:\s]+/g, ' ');
      const sourceLocation =
        prop.source === 'page-properties-macro'
          ? `Page Properties: ${clip(prop.key, 32)}`
          : `Metadata table: ${clip(prop.key, 32)}`;

      if (TYPE_PROPERTY_KEYS.has(normalizedKey)) {
        const val = prop.value.trim();
        if (PROPERTY_DECISION_TYPE_PATTERN.test(val)) {
          setClassification('decision');
          cues.push(
            withVersion({
              kind: 'page-property',
              sourceField: 'page-properties',
              role: 'classification',
              location: sourceLocation,
              matchedText: clip(`${prop.key}: ${val}`),
              structured: true,
            }),
          );
        } else if (PROPERTY_REQUIREMENT_TYPE_PATTERN.test(val)) {
          setClassification('requirement');
          cues.push(
            withVersion({
              kind: 'page-property',
              sourceField: 'page-properties',
              role: 'classification',
              location: sourceLocation,
              matchedText: clip(`${prop.key}: ${val}`),
              structured: true,
            }),
          );
        }
        continue;
      }

      if (STATUS_PROPERTY_KEYS.has(normalizedKey)) {
        const macroCandidate = prop.statusMacros
          .map((macroText) => parseSupersededFromValue(macroText, STRUCTURED_STATUS_TOKEN_PATTERN))
          .find(Boolean);
        const valueCandidate = parseSupersededFromValue(
          prop.value,
          STRUCTURED_STATUS_TOKEN_PATTERN,
        );
        const matched = macroCandidate ?? valueCandidate;
        if (matched) {
          supersededStatus ??= matched.status;
          cues.push(
            withVersion({
              kind: 'page-property',
              sourceField: 'page-properties',
              role: 'lifecycle-status',
              location: sourceLocation,
              matchedText: formatStatusMatch(`${prop.key}: `, matched),
              structured: true,
            }),
          );
        } else if (
          !isQuotedOrNegated(prop.value) &&
          ACTIVE_LIFECYCLE_STATUS_PATTERN.test(prop.value.trim())
        ) {
          hasStructuredActiveStatus = true;
        }

        if (
          normalizedKey === 'decision status' ||
          normalizedKey === 'adr status' ||
          normalizedKey === 'rfc status'
        ) {
          setClassification('decision');
          cues.push(
            withVersion({
              kind: 'page-property',
              sourceField: 'page-properties',
              role: 'classification',
              location: sourceLocation,
              matchedText: clip(`${prop.key}: ${prop.value}`),
              structured: true,
            }),
          );
        } else if (normalizedKey === 'spec status' || normalizedKey === 'requirement status') {
          setClassification('requirement');
          cues.push(
            withVersion({
              kind: 'page-property',
              sourceField: 'page-properties',
              role: 'classification',
              location: sourceLocation,
              matchedText: clip(`${prop.key}: ${prop.value}`),
              structured: true,
            }),
          );
        }
      }
    }

    // 2. Standalone status macros (excluding table macros handled via property keys above).
    for (const macro of meta.statusMacros) {
      if (macro.location === 'table') continue;
      const parsed = parseSupersededFromValue(macro.text, STRUCTURED_STATUS_TOKEN_PATTERN);
      if (parsed && !hasStructuredActiveStatus) {
        supersededStatus ??= parsed.status;
        cues.push(
          withVersion({
            kind: 'status-macro',
            sourceField: 'status-macro',
            role: 'lifecycle-status',
            location: macro.location === 'heading' ? 'Heading status macro' : 'Page status macro',
            matchedText: formatStatusMatch('Status macro: ', parsed),
            structured: true,
          }),
        );
      }
    }
  }

  // 3. Explicit Confluence labels.
  if (input.labels && (input.labels.state === 'available' || input.labels.state === 'partial')) {
    for (const rawLabel of input.labels.items) {
      const label = rawLabel.trim().toLowerCase();
      if (!label) continue;
      if (SUPERSEDED_LABELS.has(label as NonNullable<PageCueExtraction['supersededStatus']>)) {
        if (!hasStructuredActiveStatus) {
          supersededStatus ??= label as NonNullable<PageCueExtraction['supersededStatus']>;
        }
        cues.push(
          withVersion({
            kind: 'status-marker',
            sourceField: 'labels',
            role: 'lifecycle-status',
            location: 'Page labels',
            matchedText: clip(rawLabel),
            structured: true,
          }),
        );
      } else if (DECISION_LABELS.has(label)) {
        setClassification('decision');
        cues.push(
          withVersion({
            kind: 'label-cue',
            sourceField: 'labels',
            role: 'classification',
            location: 'Page labels',
            matchedText: clip(rawLabel),
            structured: true,
          }),
        );
      } else if (REQUIREMENT_LABELS.has(label)) {
        setClassification('requirement');
        cues.push(
          withVersion({
            kind: 'label-cue',
            sourceField: 'labels',
            role: 'classification',
            location: 'Page labels',
            matchedText: clip(rawLabel),
            structured: true,
          }),
        );
      }
    }
  }

  // 4. Explicit page title cues (bracketed/prefixed status tags & document identifiers only).
  if (typeof input.title === 'string' && input.title.trim()) {
    const title = input.title.trim();
    const titleStatusMatch = TITLE_EXPLICIT_STATUS_TAG_PATTERN.exec(title);
    const titleStatusToken = (
      titleStatusMatch?.[1] ??
      titleStatusMatch?.[2] ??
      titleStatusMatch?.[3] ??
      titleStatusMatch?.[4]
    )?.toLowerCase();
    if (
      (titleStatusToken === 'superseded' ||
        titleStatusToken === 'deprecated' ||
        titleStatusToken === 'rejected') &&
      !isQuotedOrNegated(title) &&
      !hasStructuredActiveStatus
    ) {
      supersededStatus ??= titleStatusToken;
      cues.push(
        withVersion({
          kind: 'status-marker',
          sourceField: 'title',
          role: 'lifecycle-status',
          location: 'Page title',
          matchedText: clip(title),
          structured: true,
        }),
      );
    }

    if (TITLE_DECISION_PATTERN.test(title)) {
      setClassification('decision');
      cues.push(
        withVersion({
          kind: 'title-cue',
          sourceField: 'title',
          role: 'classification',
          location: 'Page title',
          matchedText: clip(title),
          structured: true,
        }),
      );
    } else if (TITLE_REQUIREMENT_PATTERN.test(title)) {
      setClassification('requirement');
      cues.push(
        withVersion({
          kind: 'title-cue',
          sourceField: 'title',
          role: 'classification',
          location: 'Page title',
          matchedText: clip(title),
          structured: true,
        }),
      );
    }
  }

  // 5. Explicit ADF headings (or markdown heading fallback if ADF metadata was unavailable).
  if (meta) {
    for (const heading of meta.headings) {
      const headingLocation = `Heading (h${heading.level})`;
      const statusCandidate =
        parseSupersededFromValue(heading.text, FALLBACK_STATUS_KV_PATTERN) ??
        parseSupersededFromValue(heading.text, FALLBACK_BRACKET_STATUS_PATTERN);
      if (statusCandidate && !hasStructuredActiveStatus) {
        supersededStatus ??= statusCandidate.status;
        cues.push(
          withVersion({
            kind: 'status-marker',
            sourceField: 'headings',
            role: 'lifecycle-status',
            location: headingLocation,
            matchedText: formatStatusMatch('', statusCandidate),
            structured: true,
          }),
        );
      }
      if (DECISION_HEADING_PATTERN.test(heading.text)) {
        setClassification('decision');
        cues.push(
          withVersion({
            kind: 'heading-cue',
            sourceField: 'headings',
            role: 'classification',
            location: headingLocation,
            matchedText: clip(heading.text),
            structured: true,
          }),
        );
      } else if (REQUIREMENT_HEADING_PATTERN.test(heading.text)) {
        setClassification('requirement');
        cues.push(
          withVersion({
            kind: 'heading-cue',
            sourceField: 'headings',
            role: 'classification',
            location: headingLocation,
            matchedText: clip(heading.text),
            structured: true,
          }),
        );
      }
    }
  }

  // 6. Bounded text-marker fallback (excluding code blocks, blockquotes, quotes, and negations).
  const content = input.content;
  const contentScanned = Boolean(
    content && (content.state === 'available' || content.state === 'partial'),
  );
  const contentTruncated = Boolean(
    (content &&
      content.state === 'partial' &&
      content.reasons.some(
        (reason) =>
          reason === 'character-limit' || reason === 'element-limit' || reason === 'depth-limit',
      )) ||
    meta?.truncated,
  );

  if (content && (content.state === 'available' || content.state === 'partial')) {
    const rawLines = meta
      ? meta.proseLines.slice(0, MAX_LINES_TO_SCAN)
      : content.text.split(/\r?\n/).slice(0, MAX_LINES_TO_SCAN);

    let inCodeFence = false;
    for (const rawLine of rawLines) {
      const line = rawLine.trim();
      if (!line) continue;
      if (line.startsWith('```') || line.startsWith('~~~')) {
        inCodeFence = !inCodeFence;
        continue;
      }
      if (inCodeFence || isQuotedOrNegated(line)) continue;

      if (!meta) {
        const mdHeading = MARKDOWN_HEADING_PATTERN.exec(line);
        const headingText = mdHeading?.[1]?.trim();
        if (headingText) {
          if (DECISION_HEADING_PATTERN.test(headingText)) {
            setClassification('decision');
            cues.push(
              withVersion({
                kind: 'heading-cue',
                sourceField: 'headings',
                role: 'classification',
                location: 'Markdown heading',
                matchedText: clip(headingText),
                structured: false,
              }),
            );
          } else if (REQUIREMENT_HEADING_PATTERN.test(headingText)) {
            setClassification('requirement');
            cues.push(
              withVersion({
                kind: 'heading-cue',
                sourceField: 'headings',
                role: 'classification',
                location: 'Markdown heading',
                matchedText: clip(headingText),
                structured: false,
              }),
            );
          }
        }
      }

      if (hasStructuredActiveStatus) continue;

      const kvStatus = parseSupersededFromValue(line, FALLBACK_STATUS_KV_PATTERN);
      if (kvStatus) {
        supersededStatus ??= kvStatus.status;
        cues.push(
          withVersion({
            kind: 'status-marker',
            sourceField: 'content',
            role: 'lifecycle-status',
            location: 'Content status marker',
            matchedText: formatStatusMatch('Status: ', kvStatus),
            structured: false,
          }),
        );
        continue;
      }

      const bracketStatus = parseSupersededFromValue(line, FALLBACK_BRACKET_STATUS_PATTERN);
      if (bracketStatus) {
        supersededStatus ??= bracketStatus.status;
        cues.push(
          withVersion({
            kind: 'status-marker',
            sourceField: 'content',
            role: 'lifecycle-status',
            location: 'Content status marker',
            matchedText: `[${bracketStatus.status.charAt(0).toUpperCase()}${bracketStatus.status.slice(1)}]`,
            structured: false,
          }),
        );
        continue;
      }

      const directiveStatus = parseSupersededFromValue(line, FALLBACK_DIRECTIVE_STATUS_PATTERN);
      if (directiveStatus) {
        supersededStatus ??= directiveStatus.status;
        cues.push(
          withVersion({
            kind: 'status-marker',
            sourceField: 'content',
            role: 'lifecycle-status',
            location: 'Content status marker',
            matchedText: formatStatusMatch('', directiveStatus),
            structured: false,
          }),
        );
      }
    }
  }

  return {
    isDecisionOrSpec: classificationBasis !== 'unclassified' || Boolean(supersededStatus),
    classificationBasis,
    ...(supersededStatus ? { supersededStatus } : {}),
    cues,
    contentScanned,
    contentTruncated,
  };
}
