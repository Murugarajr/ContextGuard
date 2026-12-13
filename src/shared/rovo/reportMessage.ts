import { readFromJiraCount } from '../context/dependencySource';
import { groupImpact, groupRepeated, type Group } from '../risk/groupFindings';
import type { ContextSources, SourceResult } from '../types/context';
import type { EvidenceLink } from '../types/evidence';
import type { ReleaseRiskReport, RiskFinding } from '../types/risk';

export const MAX_RISKS = 5;
export const MAX_LINKS_PER_RISK = 3;
/** Source code used when ContextGuard stopped waiting for a source. */
export const TIMED_OUT = 'timed-out';

const SEVERITY_ORDER: Record<RiskFinding['severity'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

/**
 * Names and titles are written by other people and are read by the agent's model. Remove links,
 * markup and invisible characters so a title can't add formatting, and keep it short.
 */
export function plainText(value: string, maxLength = 120): string {
  const cleaned = value
    .replace(/\p{C}/gu, ' ')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '(link removed)')
    .replace(/[[{]/g, '(')
    .replace(/[\]}]/g, ')')
    .replace(/[*`<>|\\#~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const characters = [...cleaned];
  return characters.length <= maxLength
    ? cleaned
    : `${characters
        .slice(0, maxLength - 1)
        .join('')
        .trimEnd()}…`;
}

/** Only links on the trusted Jira site are returned; without a known site there are none. */
function siteLink(url: string | undefined, origin: string | undefined): string | undefined {
  if (!url || !origin) return undefined;
  try {
    const resolved = new URL(url, origin);
    return resolved.origin === origin
      ? resolved.href.replace(/\(/g, '%28').replace(/\)/g, '%29')
      : undefined;
  } catch {
    return undefined;
  }
}

const count = (amount: number, singular: string, plural: string): string =>
  `${amount} ${amount === 1 ? singular : plural}`;

export function headline(report: ReleaseRiskReport): string {
  const critical = report.findings.filter((finding) => finding.severity === 'critical').length;
  if (critical > 0)
    return `Not ready: ${count(critical, 'critical risk is', 'critical risks are')} open.`;
  if (report.findings.length > 0)
    return `Needs review: ${count(report.findings.length, 'risk is', 'risks are')} open.`;
  return report.isPartialAssessment
    ? 'No risks found in what was checked, but some evidence is missing.'
    : 'No risks found in what was checked.';
}

function links(evidence: readonly EvidenceLink[], origin: string | undefined): string {
  const unique = new Map<string, string>();
  for (const item of evidence) {
    const url = siteLink(item.url, origin);
    if (url && !unique.has(url)) unique.set(url, `[${plainText(item.label, 80)}](${url})`);
  }
  const shown = [...unique.values()].slice(0, MAX_LINKS_PER_RISK);
  const more = unique.size - shown.length;
  return shown.length === 0
    ? ''
    : ` Evidence: ${shown.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`;
}

function risk(group: Group<RiskFinding>, index: number, origin: string | undefined): string {
  const finding = group.items[0]!;
  const severity = finding.severity.charAt(0).toUpperCase() + finding.severity.slice(1);
  const impact = groupImpact(group);
  const points = impact > 0 ? `−${impact}` : 'no points';
  return (
    `${index + 1}. **${severity} (${points}):** ${plainText(group.title, 160)}. ` +
    `Next: ${plainText(group.recommendedAction ?? finding.recommendedAction, 240)}${links(
      group.items.flatMap((item) => item.evidence),
      origin,
    )}`
  );
}

function sourceGap(
  name: string,
  source: SourceResult<unknown>,
  partial: string,
): string | undefined {
  if ('data' in source) return source.state === 'partial' ? partial : undefined;
  if (source.state === 'unavailable')
    return source.reason === 'not-connected' ? `${name} (not connected)` : name;
  if (source.state === 'denied') return `${name} (you don't have access)`;
  return source.code === TIMED_OUT ? `${name} (took too long)` : `${name} (could not be read)`;
}

function notChecked(report: ReleaseRiskReport, sources: ContextSources): string[] {
  const issues = sources.jira.state === 'partial' ? sources.jira.data.issues.length : 0;
  const gaps = [
    sourceGap('Jira issues', sources.jira, `Jira issues after the first ${issues}`),
    sourceGap('Confluence pages', sources.confluence, 'some linked Confluence pages'),
    sourceGap(
      'cross-release dependencies',
      sources.teamworkGraph,
      'data' in sources.teamworkGraph &&
        readFromJiraCount(sources.teamworkGraph.data.dependencyStates) > 0
        ? 'Teamwork Graph dependencies (Jira issue links were used instead)'
        : 'some dependencies',
    ),
    sourceGap('Bitbucket pull requests', sources.bitbucket, 'some Bitbucket pull requests'),
  ].filter((gap): gap is string => gap !== undefined);
  if (report.notEvaluatedItems.length > 0)
    gaps.push(
      count(
        report.notEvaluatedItems.length,
        'individual check without enough evidence',
        'individual checks without enough evidence',
      ),
    );
  return gaps;
}

/** Writes the complete reply. Score, headline and risks are fixed here, never by the model. */
export function reportMessage(input: {
  project: { key: string; name: string };
  release: { title: string; status: string };
  /** True when the user named no release and this is the project's only unreleased version. */
  assumed: boolean;
  report: ReleaseRiskReport;
  sources: ContextSources;
  origin: string | undefined;
  /** AI claim candidates are off in some environments; never send the user to a disabled panel. */
  aiPanelAvailable: boolean;
}): string {
  const { project, release, report, sources, origin } = input;
  const projectLabel = `${plainText(project.name, 80)} (${plainText(project.key, 40)})`;
  // Repeated findings share one line, so they can't push different risks out of the reply.
  const ranked = groupRepeated(report.findings).sort(
    (a, b) =>
      SEVERITY_ORDER[a.items[0]!.severity] - SEVERITY_ORDER[b.items[0]!.severity] ||
      groupImpact(b) - groupImpact(a),
  );
  const shown = ranked.slice(0, MAX_RISKS);
  const hidden = ranked.slice(MAX_RISKS).flatMap((group) => group.items);
  const hiddenPoints = hidden.reduce((sum, finding) => sum + Math.max(0, finding.scoreImpact), 0);
  const gaps = notChecked(report, sources);

  return [
    `**${plainText(release.title)}** in ${projectLabel}, ${plainText(release.status, 40)}: ` +
      `**${report.confidenceScore} / 100. ${headline(report)}**`,
    ...(input.assumed
      ? ['You did not name a release, so this is the only unreleased version in the project.']
      : []),
    ...(shown.length > 0
      ? [shown.map((finding, index) => risk(finding, index, origin)).join('\n')]
      : []),
    ...(hidden.length > 0
      ? [
          `${count(hidden.length, 'more risk', 'more risks')} (−${hiddenPoints}) ${hidden.length === 1 ? 'is' : 'are'} listed in the ContextGuard panel.`,
        ]
      : []),
    ...(gaps.length > 0
      ? [`**Not checked:** ${gaps.join('; ')}. The score covers only what was checked.`]
      : []),
    input.aiPanelAvailable
      ? 'AI claim candidates, such as conflicts between a decision and an issue, are not included here. Run them in the ContextGuard panel.'
      : 'Whether a decision page and an issue say different things was not checked.',
  ].join('\n\n');
}
