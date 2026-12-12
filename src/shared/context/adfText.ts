import type { AcceptanceCriteria, DescriptionText } from '../types/jiraContext';

export const TEXT_LIMITS = { elements: 1000, depth: 24, characters: 20000 } as const;
const blockTypes = new Set([
  'paragraph',
  'heading',
  'listItem',
  'blockquote',
  'codeBlock',
  'tableRow',
]);
const containerTypes = new Set([
  'doc',
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'listItem',
  'blockquote',
  'codeBlock',
  'panel',
  'table',
  'tableRow',
  'tableCell',
  'tableHeader',
  'expand',
  'nestedExpand',
]);
const record = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

/**
 * Opt-in extraction variants. The defaults preserve the original behaviour used by every
 * deterministic rule; only semantic claim extraction asks for the stricter variants.
 */
export type JiraTextOptions = {
  /** `placeholder` writes `[person]` instead of a mention's display name. Default `text`. */
  mentions?: 'text' | 'placeholder';
  /** `omit` skips code block content entirely. Default `include`. */
  codeBlocks?: 'include' | 'omit';
};

/** Display plain text only. Never render Jira's HTML, fetch embedded media or execute marks. */
export function extractJiraText(
  value: unknown,
  present = true,
  characterBudget: number = TEXT_LIMITS.characters,
  options: JiraTextOptions = {},
): DescriptionText {
  if (!present) return { state: 'unavailable', reason: 'missing' };
  if (value === null) return { state: 'available', text: '', reasons: [] };
  const root = record(value);
  if (root?.type !== 'doc' || root.version !== 1 || !Array.isArray(root.content))
    return { state: 'unavailable', reason: 'malformed' };
  const reasons = new Set<string>();
  const maxCharacters = Math.max(0, Math.min(TEXT_LIMITS.characters, Math.floor(characterBudget)));
  let elements = 0;
  let text = '';
  function append(part: string) {
    const remaining = maxCharacters - text.length;
    if (part.length > remaining) reasons.add('character-limit');
    text += part.slice(0, Math.max(0, remaining));
  }
  function visit(raw: unknown, depth: number) {
    if (++elements > TEXT_LIMITS.elements) {
      reasons.add('element-limit');
      return;
    }
    if (depth > TEXT_LIMITS.depth) {
      reasons.add('depth-limit');
      return;
    }
    const node = record(raw);
    if (!node || typeof node.type !== 'string') {
      reasons.add('malformed-fragment');
      return;
    }
    if (node.type === 'text') {
      if (typeof node.text !== 'string') reasons.add('malformed-fragment');
      else append(node.text);
      return;
    }
    if (node.type === 'hardBreak') {
      append('\n');
      return;
    }
    if (node.type === 'mention') {
      if (options.mentions === 'placeholder') {
        append('[person]');
        return;
      }
      const attrs = record(node.attrs);
      if (typeof attrs?.text === 'string') append(attrs.text);
      else reasons.add('unsupported-node');
      return;
    }
    if (node.type === 'codeBlock' && options.codeBlocks === 'omit') {
      append('\n');
      return;
    }
    if (!containerTypes.has(node.type)) {
      reasons.add('unsupported-node');
      return;
    }
    if (node.type === 'heading') {
      const level = record(node.attrs)?.level;
      if (!Number.isInteger(level) || (level as number) < 1 || (level as number) > 6)
        reasons.add('malformed-fragment');
    }
    if (node.content === undefined && ['paragraph', 'heading', 'codeBlock'].includes(node.type)) {
      append('\n');
      return;
    }
    if (!Array.isArray(node.content)) {
      reasons.add('malformed-fragment');
      return;
    }
    for (const child of node.content) {
      if (elements >= TEXT_LIMITS.elements) {
        reasons.add('element-limit');
        break;
      }
      if (text.length >= maxCharacters) {
        reasons.add('character-limit');
        break;
      }
      visit(child, depth + 1);
    }
    if (blockTypes.has(node.type)) append('\n');
  }
  visit(root, 0);
  return {
    state: reasons.size ? 'partial' : 'available',
    text: text.trim(),
    reasons: [...reasons],
  };
}

/** This reports an explicit section, never all acceptance criteria across Jira/custom fields. */
export function extractAcceptanceCriteria(
  value: unknown,
  description: DescriptionText,
  options: JiraTextOptions = {},
): AcceptanceCriteria {
  if (description.state === 'unavailable')
    return {
      state: 'unavailable',
      reason: description.reason === 'missing' ? 'missing-description' : 'malformed-description',
    };
  if (description.state === 'partial')
    return { state: 'unavailable', reason: 'partial-description' };
  if (value === null)
    return { state: 'not-found-in-description', basis: 'explicit-description-heading' };
  const root = record(value);
  const content = root?.content as unknown[];
  for (let i = 0; i < content.length; i++) {
    const heading = record(content[i]);
    const attrs = record(heading?.attrs);
    if (
      heading?.type !== 'heading' ||
      !Number.isInteger(attrs?.level) ||
      (attrs!.level as number) < 1 ||
      (attrs!.level as number) > 6
    )
      continue;
    const headingText = extractJiraText({ type: 'doc', version: 1, content: [heading] });
    if (
      headingText.state !== 'available' ||
      headingText.text.trim().toLowerCase() !== 'acceptance criteria'
    )
      continue;
    const section: unknown[] = [];
    for (let j = i + 1; j < content.length; j++) {
      const next = record(content[j]);
      const level = record(next?.attrs)?.level;
      if (
        next?.type === 'heading' &&
        typeof level === 'number' &&
        level <= (attrs!.level as number)
      )
        break;
      section.push(content[j]);
    }
    const result = extractJiraText(
      { type: 'doc', version: 1, content: section },
      true,
      TEXT_LIMITS.characters,
      options,
    );
    if (result.state !== 'available')
      return { state: 'unavailable', reason: 'partial-description' };
    return { state: 'available', text: result.text, basis: 'explicit-description-heading' };
  }
  return { state: 'not-found-in-description', basis: 'explicit-description-heading' };
}
