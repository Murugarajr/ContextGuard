import type { RiskFinding } from '../types/risk';
import {
  INSUFFICIENT_AC_TITLE,
  MISSING_AC_RULE_ID,
  MISSING_AC_TITLE,
} from './missingAcceptanceCriteria';

type Titled = { ruleId: string; title: string };

export type Group<T> = {
  /** The item's own title, or a counted title when several items say the same thing. */
  title: string;
  /** Present only when several items share one next step. */
  recommendedAction?: string;
  items: T[];
};

/**
 * Only acceptance-criteria findings repeat word for word across issues. Findings from other rules
 * each name a different page, dependency or blocker, so they always stay separate.
 */
const REPEATED = [
  {
    prefix: `${MISSING_AC_TITLE}: `,
    title: (count: number) => `${count} issues have no acceptance criteria in their descriptions`,
    recommendedAction:
      'Ask the issue owners to add testable acceptance criteria under an "Acceptance criteria" heading in each Jira description.',
  },
  {
    prefix: `${INSUFFICIENT_AC_TITLE}: `,
    title: (count: number) => `${count} issues have empty or very short acceptance criteria`,
    recommendedAction:
      'Ask the issue owners to expand the acceptance criteria with clear, testable completion conditions.',
  },
];

/**
 * Display only: combines repeated items, keeping the order in which each group first appears. Every
 * item stays in its group, so scores and counts are unaffected.
 */
export function groupRepeated<T extends Titled>(items: readonly T[]): Group<T>[] {
  const groups: { kind: (typeof REPEATED)[number] | undefined; items: T[] }[] = [];
  for (const item of items) {
    const kind =
      item.ruleId === MISSING_AC_RULE_ID
        ? REPEATED.find(({ prefix }) => item.title.startsWith(prefix))
        : undefined;
    const existing = kind && groups.find((group) => group.kind === kind);
    if (existing) existing.items.push(item);
    else groups.push({ kind, items: [item] });
  }
  return groups.map(({ kind, items: members }) =>
    kind && members.length > 1
      ? {
          title: kind.title(members.length),
          recommendedAction: kind.recommendedAction,
          items: members,
        }
      : { title: members[0]!.title, items: members },
  );
}

/** Points a group takes off the score. Advisory findings count as zero. */
export const groupImpact = (group: Group<RiskFinding>): number =>
  group.items.reduce((sum, finding) => sum + Math.max(0, finding.scoreImpact), 0);
