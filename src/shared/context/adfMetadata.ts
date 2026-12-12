import type {
  ConfluenceHeading,
  ConfluencePageProperty,
  ConfluenceStatusMacro,
  ConfluenceStructuredMetadata,
} from '../types/confluence';
import { TEXT_LIMITS } from './adfText';

/** Characters kept from one heading, Page Properties value or status macro. */
export const MAX_SNIPPET_CHARS = 160;
/** Characters kept from one Page Properties key. */
export const MAX_KEY_CHARS = 60;
const MAX_HEADINGS = 80;
const MAX_PROPERTIES = 80;
const MAX_STATUS_MACROS = 80;
const MAX_PROSE_LINES = 400;
/** Characters kept from one prose line. Longer lines are clipped and recorded as clipped. */
export const MAX_PROSE_LINE_CHARS = 240;

const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ');
/** True when `clip(value, maxLength)` would shorten the value. */
const exceeds = (value: string, maxLength = MAX_SNIPPET_CHARS) =>
  normalize(value).length > maxLength;

function clip(value: string, maxLength = MAX_SNIPPET_CHARS): string {
  const normalized = normalize(value);
  return normalized.length <= maxLength
    ? normalized
    : `${normalized.slice(0, Math.max(0, maxLength - 1))}…`;
}

function readStatusExtensionText(node: Record<string, unknown>): string | undefined {
  const attrs = record(node.attrs);
  if (!attrs) return undefined;
  const extensionKey =
    typeof attrs.extensionKey === 'string' ? attrs.extensionKey.toLowerCase() : '';
  if (extensionKey !== 'status') return undefined;
  const params = record(record(attrs.parameters)?.macroParams);
  const titleVal = record(params?.title)?.value;
  if (typeof titleVal === 'string' && titleVal.trim()) return clip(titleVal);
  if (typeof attrs.text === 'string' && attrs.text.trim()) return clip(attrs.text);
  return undefined;
}

function isDetailsMacro(node: Record<string, unknown>): boolean {
  const attrs = record(node.attrs);
  if (!attrs) return false;
  const extensionKey =
    typeof attrs.extensionKey === 'string' ? attrs.extensionKey.toLowerCase() : '';
  return extensionKey === 'details' || extensionKey === 'page-properties';
}

/**
 * Extracts bounded structural metadata (headings, Page Properties / key-value tables, status macros,
 * and unquoted prose lines outside blockquotes and code blocks) from already-fetched Confluence ADF.
 * Never records user identities, mention display names, emails, or external links.
 */
export function extractConfluenceStructuredMetadata(
  value: unknown,
): ConfluenceStructuredMetadata | undefined {
  const root = record(value);
  if (root?.type !== 'doc' || root.version !== 1 || !Array.isArray(root.content)) {
    return undefined;
  }

  const headings: ConfluenceHeading[] = [];
  const pageProperties: ConfluencePageProperty[] = [];
  const statusMacros: ConfluenceStatusMacro[] = [];
  const proseLines: string[] = [];
  const clippedProseLines: number[] = [];
  const clippedHeadings: number[] = [];
  const clippedPageProperties: number[] = [];

  let elements = 0;
  let truncated = false;

  function collectInlineText(
    raw: unknown,
    depth: number,
    outStatuses: string[],
    location: ConfluenceStatusMacro['location'],
  ): string {
    if (++elements > TEXT_LIMITS.elements) {
      truncated = true;
      return '';
    }
    if (depth > TEXT_LIMITS.depth) {
      truncated = true;
      return '';
    }
    const node = record(raw);
    if (!node || typeof node.type !== 'string') return '';

    if (node.type === 'text') {
      return typeof node.text === 'string' ? node.text : '';
    }
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'mention') {
      // Preserve neutral placeholder instead of personal display names or account IDs.
      return ' ';
    }
    if (node.type === 'status') {
      const attrs = record(node.attrs);
      const text = typeof attrs?.text === 'string' ? clip(attrs.text) : '';
      const color = typeof attrs?.color === 'string' ? clip(attrs.color, 32) : undefined;
      if (text) {
        outStatuses.push(text);
        if (statusMacros.length < MAX_STATUS_MACROS) {
          statusMacros.push({ text, ...(color ? { color } : {}), location });
        }
      }
      return text;
    }
    if (
      node.type === 'extension' ||
      node.type === 'inlineExtension' ||
      node.type === 'bodiedExtension'
    ) {
      const statusText = readStatusExtensionText(node);
      if (statusText) {
        outStatuses.push(statusText);
        if (statusMacros.length < MAX_STATUS_MACROS) {
          statusMacros.push({ text: statusText, location });
        }
        return statusText;
      }
    }

    if (!Array.isArray(node.content)) return '';
    const parts: string[] = [];
    for (const child of node.content) {
      parts.push(collectInlineText(child, depth + 1, outStatuses, location));
      if (truncated) break;
    }
    const joined = parts.join('');
    if (node.type === 'paragraph' || node.type === 'listItem' || node.type === 'heading') {
      return joined ? `${joined}\n` : '';
    }
    return joined;
  }

  function visitTable(tableNode: Record<string, unknown>, depth: number, inDetails: boolean) {
    if (!Array.isArray(tableNode.content)) return;
    for (const rowRaw of tableNode.content) {
      if (++elements > TEXT_LIMITS.elements) {
        truncated = true;
        return;
      }
      const row = record(rowRaw);
      if (!row || row.type !== 'tableRow' || !Array.isArray(row.content)) continue;
      if (row.content.length !== 2) continue;

      const keyCell = record(row.content[0]);
      const valCell = record(row.content[1]);
      if (!keyCell || !valCell) continue;
      const keyIsHeader = keyCell.type === 'tableHeader';
      if (!inDetails && !keyIsHeader && pageProperties.length >= MAX_PROPERTIES) continue;

      const ignoredStatuses: string[] = [];
      const keyText = collectInlineText(keyCell, depth + 1, ignoredStatuses, 'table');
      const rawKey = clip(keyText, MAX_KEY_CHARS);
      const cellStatuses: string[] = [];
      const valText = collectInlineText(valCell, depth + 1, cellStatuses, 'table');
      const rawVal = clip(valText);
      if (!rawKey || !rawVal) continue;
      if (!inDetails && !keyIsHeader && rawKey.length > 40) continue;

      if (pageProperties.length < MAX_PROPERTIES) {
        if (exceeds(keyText, MAX_KEY_CHARS) || exceeds(valText))
          clippedPageProperties.push(pageProperties.length);
        pageProperties.push({
          key: rawKey,
          value: rawVal,
          source: inDetails ? 'page-properties-macro' : 'table',
          statusMacros: cellStatuses,
        });
      }
    }
  }

  function visit(raw: unknown, depth: number, inQuotedOrCode: boolean, inDetails: boolean) {
    if (++elements > TEXT_LIMITS.elements) {
      truncated = true;
      return;
    }
    if (depth > TEXT_LIMITS.depth) {
      truncated = true;
      return;
    }
    const node = record(raw);
    if (!node || typeof node.type !== 'string') return;

    if (node.type === 'blockquote' || node.type === 'codeBlock') {
      // Skip quoted blocks and code examples so historical/example text is never promoted to status.
      return;
    }

    if (node.type === 'heading' && !inQuotedOrCode) {
      const level = record(node.attrs)?.level;
      const safeLevel =
        typeof level === 'number' && Number.isInteger(level) && level >= 1 && level <= 6
          ? level
          : 1;
      const headingStatuses: string[] = [];
      const raw = collectInlineText(node, depth + 1, headingStatuses, 'heading');
      const text = clip(raw);
      if (text && headings.length < MAX_HEADINGS) {
        if (exceeds(raw)) clippedHeadings.push(headings.length);
        headings.push({ level: safeLevel, text });
      }
      return;
    }

    if (node.type === 'status' && !inQuotedOrCode) {
      const attrs = record(node.attrs);
      const text = typeof attrs?.text === 'string' ? clip(attrs.text) : '';
      const color = typeof attrs?.color === 'string' ? clip(attrs.color, 32) : undefined;
      if (text && statusMacros.length < MAX_STATUS_MACROS) {
        statusMacros.push({ text, ...(color ? { color } : {}), location: 'body' });
      }
      return;
    }

    if (
      (node.type === 'extension' ||
        node.type === 'inlineExtension' ||
        node.type === 'bodiedExtension') &&
      !inQuotedOrCode
    ) {
      const statusText = readStatusExtensionText(node);
      if (statusText) {
        if (statusMacros.length < MAX_STATUS_MACROS) {
          statusMacros.push({ text: statusText, location: 'body' });
        }
        return;
      }
      const nextDetails = inDetails || isDetailsMacro(node);
      if (Array.isArray(node.content)) {
        for (const child of node.content) {
          visit(child, depth + 1, inQuotedOrCode, nextDetails);
          if (truncated) break;
        }
      }
      return;
    }

    if (node.type === 'table' && !inQuotedOrCode) {
      visitTable(node, depth + 1, inDetails);
      return;
    }

    if (node.type === 'paragraph' && !inQuotedOrCode) {
      const inlineStatuses: string[] = [];
      const text = collectInlineText(node, depth + 1, inlineStatuses, 'body');
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed && proseLines.length < MAX_PROSE_LINES) {
          const line = clip(trimmed, MAX_PROSE_LINE_CHARS);
          if (trimmed.replace(/\s+/g, ' ').length > MAX_PROSE_LINE_CHARS)
            clippedProseLines.push(proseLines.length);
          proseLines.push(line);
        }
      }
      return;
    }

    if (!Array.isArray(node.content)) return;
    for (const child of node.content) {
      visit(child, depth + 1, inQuotedOrCode, inDetails);
      if (truncated) break;
    }
  }

  visit(root, 0, false, false);

  return {
    headings,
    pageProperties,
    statusMacros,
    proseLines,
    // Separate from `truncated`, which deterministic drift rules read as "content incomplete":
    // clipped text keeps its leading characters exactly as before, so drift behaviour is unchanged.
    ...(clippedProseLines.length > 0 ? { clippedProseLines } : {}),
    ...(clippedHeadings.length > 0 ? { clippedHeadings } : {}),
    ...(clippedPageProperties.length > 0 ? { clippedPageProperties } : {}),
    truncated,
  };
}
