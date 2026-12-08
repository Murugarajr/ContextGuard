import { sourceHasData } from '../context/releaseContext';
import type { AggregatedConfluencePageState, ConfluenceVersion } from '../types/confluence';
import type { ReleaseContext } from '../types/context';
import type {
  DecisionCueProvenance,
  DriftEvaluation,
  DriftReport,
  PageCueExtraction,
  PageVersionHistorySummary,
  PostWorkIssueVersions,
} from '../types/drift';
import type { EvidenceLink } from '../types/evidence';
import type { ReleaseIssue } from '../types/release';
import type { RiskFinding } from '../types/risk';
import { extractPageCues } from './pageCues';

export const DECISION_DRIFT_RULE_ID = 'decision-drift';
export const DECISION_SUPERSEDED_RULE_ID = 'decision-superseded';
export const DECISION_CHANGED_AFTER_WORK_RULE_ID = 'decision-changed-after-work';
export const DONE_WORK_UNREADY_DEPENDENCY_RULE_ID = 'done-work-unready-dependency';

export const DECISION_SUPERSEDED_DEDUCTION = 15;
export const DECISION_CHANGED_AFTER_WORK_DEDUCTION = 10;
export const DONE_WORK_UNREADY_DEPENDENCY_DEDUCTION = 0;

function validIsoMs(value: unknown): number | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function issueUpdatedIso(issue: ReleaseIssue): string | undefined {
  if (issue.jiraContext?.recentActivity.state === 'available') {
    return issue.jiraContext.recentActivity.value.updatedAt;
  }
  return issue.updatedAt;
}

function uniqueReferencedPageIds(
  issues: readonly ReleaseIssue[],
): { pageId: string; url: string }[] {
  const seen = new Map<string, { pageId: string; url: string }>();
  for (const issue of issues) {
    if (issue.descriptionReferences.state !== 'available') continue;
    for (const ref of issue.descriptionReferences.references) {
      if (!seen.has(ref.pageId)) {
        seen.set(ref.pageId, { pageId: ref.pageId, url: ref.url });
      }
    }
  }
  return [...seen.values()];
}

function synthesizeConfluenceStates(context: ReleaseContext): AggregatedConfluencePageState[] {
  const refsByPage = new Map<string, ReleaseIssue[]>();
  for (const issue of context.issues) {
    if (issue.descriptionReferences.state !== 'available') continue;
    for (const ref of issue.descriptionReferences.references) {
      const list = refsByPage.get(ref.pageId) ?? [];
      list.push(issue);
      refsByPage.set(ref.pageId, list);
    }
  }

  return context.pages.map((page) => {
    const primary = page.evidence[0];
    const refs = (refsByPage.get(page.id) ?? []).map((issue) => ({
      issueId: issue.id,
      issueKey: issue.key,
      issueUrl: issue.url,
      collectedAt: issue.collectedAt,
    }));
    return {
      state: 'collected' as const,
      pageId: page.id,
      url: primary?.url ?? `/wiki/pages/viewpage.action?pageId=${page.id}`,
      referencedBy: refs,
      collectedAt: primary?.collectedAt ?? context.collectionWindow.lastCollectedAt,
      data: {
        title: page.title
          ? { state: 'available' as const, value: page.title }
          : { state: 'unavailable' as const, reason: 'missing' as const },
        version:
          Number.isSafeInteger(page.version) && page.version > 0
            ? { state: 'available' as const, value: page.version }
            : { state: 'unavailable' as const, reason: 'missing' as const },
        ownerId: page.ownerId,
        modifiedAt: page.modifiedAt,
        content:
          page.content.state === 'available'
            ? { state: 'available' as const, text: page.content.value, reasons: [] }
            : { state: 'unavailable' as const, reason: page.content.reason },
        classification: 'unverified' as const,
        ...(page.structuredMetadata ? { structuredMetadata: page.structuredMetadata } : {}),
      },
      labels:
        page.labels.state === 'available'
          ? {
              state: 'available' as const,
              items: page.labels.value,
              evidence: [],
              coverage: {
                pagesRetrieved: 1,
                hasMore: false,
                scope: 'visible-page-labels' as const,
              },
              reasons: [],
            }
          : { state: 'not-requested' as const },
      versions: page.versions ?? { state: 'not-requested' as const },
    };
  });
}

function confluenceNotCollectedReason(
  reason: Extract<AggregatedConfluencePageState, { state: 'not-collected' }>['reason'],
): string {
  switch (reason) {
    case 'limit-reached':
      return 'Page was not collected because the per-release Confluence page cap was reached.';
    case 'not-connected':
      return 'Page was not collected because Confluence is not connected.';
    case 'authentication-required':
      return 'Page was not collected because Confluence user authentication is required.';
    case 'rate-limited':
      return 'Page was not collected because Confluence rate limits were reached.';
    case 'site-unavailable':
    case 'site-lookup-failed':
      return 'Page was not collected because trusted Jira site metadata was unavailable.';
  }
}

function issueEvidence(issue: ReleaseIssue): EvidenceLink {
  return {
    id: `jira:${issue.id}`,
    source: 'jira',
    type: 'jira-issue',
    label: issue.key,
    objectKey: issue.key,
    url: issue.url,
    collectedAt: issue.collectedAt,
  };
}

function pickPrimaryCue(
  cues: readonly DecisionCueProvenance[],
  role: NonNullable<DecisionCueProvenance['role']>,
): DecisionCueProvenance | undefined {
  const roleMatches = cues.filter((cue) => cue.role === role);
  if (roleMatches.length > 0) {
    return roleMatches.find((cue) => cue.structured) ?? roleMatches[0];
  }
  if (role === 'lifecycle-status') {
    return (
      cues.find(
        (cue) =>
          cue.kind === 'page-property' ||
          cue.kind === 'status-macro' ||
          cue.kind === 'status-marker',
      ) ?? cues[0]
    );
  }
  return cues.find((cue) => cue.kind !== 'status-marker') ?? cues[0];
}

function sortedVersions(items: readonly ConfluenceVersion[]): ConfluenceVersion[] {
  return [...items].sort((a, b) => a.number - b.number);
}

function summarizeVersionHistory(
  entry: Extract<AggregatedConfluencePageState, { state: 'collected' }>,
  supersededStatus: PageCueExtraction['supersededStatus'],
  currentVersion: number | undefined,
  modifiedIso: string | undefined,
): {
  summary: PageVersionHistorySummary;
  postWorkVersionNumbers: (sinceMs: number) => number[];
  /** Whether post-work version lists derived from this history are complete. */
  postWorkCoverage: PostWorkIssueVersions['coverage'];
  /** Operator-facing limitation sentence when post-work lists are not complete. */
  postWorkLimitation?: string;
  historyUnavailableReason?: string;
} {
  const versionsState = entry.versions;

  if (versionsState.state === 'not-requested') {
    return {
      summary: {
        availability: 'not-requested',
        ...(currentVersion !== undefined ? { currentVersion } : {}),
        inspectedVersions: currentVersion !== undefined ? [currentVersion] : [],
      },
      postWorkVersionNumbers: () => [],
      postWorkCoverage: 'unavailable',
      postWorkLimitation:
        'Confluence version history was not collected; post-work versions per issue could not be determined.',
    };
  }

  if (
    versionsState.state === 'unavailable' ||
    versionsState.state === 'denied' ||
    versionsState.state === 'failed' ||
    !('items' in versionsState)
  ) {
    return {
      summary: {
        availability: 'unavailable',
        ...(currentVersion !== undefined ? { currentVersion } : {}),
        inspectedVersions: currentVersion !== undefined ? [currentVersion] : [],
        statusTransitionNote:
          'Confluence version history was unavailable; earliest marker version could not be determined.',
      },
      postWorkVersionNumbers: () => [],
      postWorkCoverage: 'unavailable',
      postWorkLimitation: `Confluence version history was unavailable (${versionsState.reason}); post-work versions per issue could not be determined.`,
      historyUnavailableReason: `Confluence version history is unavailable (${versionsState.reason}); version-level drift history could not be evaluated.`,
    };
  }

  const ordered = sortedVersions(versionsState.items);
  const inspectedVersions = ordered.map((item) => item.number);
  const postWorkVersionNumbers = (sinceMs: number) =>
    ordered
      .filter((item) => {
        if (item.createdAt.state !== 'available') return false;
        const ms = validIsoMs(item.createdAt.value);
        return ms !== undefined && ms > sinceMs;
      })
      .map((item) => item.number);
  const untimedVersionCount = ordered.filter(
    (item) =>
      item.createdAt.state !== 'available' || validIsoMs(item.createdAt.value) === undefined,
  ).length;
  const untimedLimitation =
    untimedVersionCount > 0
      ? `${untimedVersionCount} Confluence version ${untimedVersionCount === 1 ? 'entry lacks' : 'entries lack'} a valid timestamp; post-work version lists may be incomplete.`
      : undefined;

  const earliestCueVersion = supersededStatus
    ? ordered.find((item) => item.statusCue !== undefined)
    : undefined;

  let firstSupersededVersion: number | undefined;
  let firstSupersededAt: string | undefined;
  let statusTransitionNote: string | undefined;

  if (supersededStatus) {
    if (earliestCueVersion) {
      firstSupersededVersion = earliestCueVersion.number;
      firstSupersededAt =
        earliestCueVersion.createdAt.state === 'available'
          ? earliestCueVersion.createdAt.value
          : undefined;
      statusTransitionNote = `Explicit status marker first recorded in v${firstSupersededVersion}${firstSupersededAt ? ` (${firstSupersededAt})` : ''}${earliestCueVersion.statusCueText ? ` (${earliestCueVersion.statusCueText})` : ''}.`;
    } else if (versionsState.state === 'available' && currentVersion === 1) {
      firstSupersededVersion = 1;
      firstSupersededAt = modifiedIso;
      statusTransitionNote = `Explicit status marker appeared on initial v1${modifiedIso ? ` (${modifiedIso})` : ''}.`;
    } else if (versionsState.state === 'available' && currentVersion !== undefined) {
      statusTransitionNote = `Explicit marker verified on current v${currentVersion}; earlier version bodies were not crawled (${ordered.length} version metadata ${ordered.length === 1 ? 'entry' : 'entries'} inspected).`;
    } else if (versionsState.state === 'partial') {
      statusTransitionNote =
        'Confluence version history is partial; earliest version carrying the superseded marker could not be verified.';
    }
  }

  if (versionsState.state === 'partial') {
    const reasonsText =
      versionsState.reasons.length > 0 ? versionsState.reasons.join(', ') : 'bounded coverage';
    return {
      summary: {
        availability: 'partial',
        ...(currentVersion !== undefined ? { currentVersion } : {}),
        inspectedVersions,
        ...(firstSupersededVersion !== undefined ? { firstSupersededVersion } : {}),
        ...(firstSupersededAt ? { firstSupersededAt } : {}),
        ...(statusTransitionNote ? { statusTransitionNote } : {}),
      },
      postWorkVersionNumbers,
      postWorkCoverage: 'partial',
      postWorkLimitation: `Confluence version history is partial (${reasonsText}); post-work version lists may be incomplete.${untimedLimitation ? ` ${untimedLimitation}` : ''}`,
      historyUnavailableReason: `Confluence version history is partial (${reasonsText}); complete version timeline could not be verified.`,
    };
  }

  return {
    summary: {
      availability: 'available',
      ...(currentVersion !== undefined ? { currentVersion } : {}),
      inspectedVersions,
      ...(firstSupersededVersion !== undefined ? { firstSupersededVersion } : {}),
      ...(firstSupersededAt ? { firstSupersededAt } : {}),
      ...(statusTransitionNote ? { statusTransitionNote } : {}),
    },
    postWorkVersionNumbers,
    postWorkCoverage: untimedLimitation ? 'partial' : 'complete',
    ...(untimedLimitation ? { postWorkLimitation: untimedLimitation } : {}),
  };
}

function formatCueLocation(cue: DecisionCueProvenance | undefined, fallback: string): string {
  if (!cue) return fallback;
  const place = cue.location ?? cue.sourceField;
  return `${place} ("${cue.matchedText}")`;
}

/** Joins items as "A", "A and B", or "A, B, and C". */
export function joinWithAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/** Formats one affected issue's post-work version list, e.g. "post-work versions: v2, v3". */
export function describeIssuePostWorkVersions(entry: PostWorkIssueVersions): string {
  if (entry.coverage === 'unavailable') return 'post-work versions undetermined';
  const qualifier = entry.coverage === 'partial' ? ' observed in partial history' : '';
  if (entry.versions.length === 0) {
    return `no timestamped post-work versions${qualifier || ' in collected history'}`;
  }
  const noun = entry.versions.length === 1 ? 'version' : 'versions';
  return `post-work ${noun}${qualifier}: v${entry.versions.join(', v')}`;
}

/** Formats "PAY-1: v2, v3; PAY-2: v3" style per-issue post-work summaries for disclosures. */
export function describePostWorkByIssue(entries: readonly PostWorkIssueVersions[]): string {
  return entries
    .map((entry) => {
      if (entry.coverage === 'unavailable') return `${entry.issueKey}: undetermined`;
      const versions = entry.versions.length > 0 ? `v${entry.versions.join(', v')}` : 'none';
      return `${entry.issueKey}: ${versions}${entry.coverage === 'partial' ? ' (partial history)' : ''}`;
    })
    .join('; ');
}

/**
 * Evaluates conservative, deterministic decision drift over already-collected Jira, Confluence,
 * and Teamwork Graph data without external LLMs or additional API scopes.
 */
export function evaluateDecisionDrift(context: ReleaseContext): DriftReport {
  const issuesById = new Map(context.issues.map((issue) => [issue.id, issue]));
  const evaluations: DriftEvaluation[] = [];
  const suppressedStalePageIds: string[] = [];

  const confluence = context.sources.confluence;
  const referencedPages = uniqueReferencedPageIds(context.issues);

  if (!sourceHasData(confluence)) {
    const reason =
      confluence.state === 'denied'
        ? 'Confluence page access was denied for the current user.'
        : confluence.state === 'error'
          ? `Confluence retrieval failed (${confluence.code}).`
          : confluence.state === 'unavailable' && confluence.reason === 'not-connected'
            ? 'Confluence is not connected to this installation.'
            : 'Referenced Confluence page has not been collected yet.';
    for (const ref of referencedPages) {
      evaluations.push({
        ruleId: DECISION_DRIFT_RULE_ID,
        targetId: ref.pageId,
        outcome: 'not-evaluated',
        reason,
      });
    }
  } else {
    const pageStates = confluence.data.pageStates ?? synthesizeConfluenceStates(context);
    for (const entry of pageStates) {
      if (entry.state === 'not-collected') {
        evaluations.push({
          ruleId: DECISION_DRIFT_RULE_ID,
          targetId: entry.pageId,
          outcome: 'not-evaluated',
          reason: confluenceNotCollectedReason(entry.reason),
        });
        continue;
      }
      if (entry.state !== 'collected') {
        evaluations.push({
          ruleId: DECISION_DRIFT_RULE_ID,
          targetId: entry.pageId,
          outcome: 'not-evaluated',
          reason: `Confluence page retrieval failed or target was inaccessible (${entry.reason}).`,
        });
        continue;
      }

      const pageTitle =
        entry.data.title.state === 'available' ? entry.data.title.value : `Page ${entry.pageId}`;
      const version =
        entry.data.version.state === 'available' &&
        Number.isSafeInteger(entry.data.version.value) &&
        entry.data.version.value > 0
          ? entry.data.version.value
          : undefined;
      const modifiedIso =
        entry.data.modifiedAt.state === 'available' ? entry.data.modifiedAt.value : undefined;
      const modifiedMs = validIsoMs(modifiedIso);

      const cues = extractPageCues({
        title: entry.data.title.state === 'available' ? entry.data.title.value : undefined,
        version,
        content: entry.data.content,
        labels: entry.labels,
        structuredMetadata: entry.data.structuredMetadata,
      });

      const versionHistory = summarizeVersionHistory(
        entry,
        cues.supersededStatus,
        version,
        modifiedIso,
      );
      // The page-level history limitation is carried once as structured data so the UI can disclose
      // it a single time per page instead of repeating it inside every finding explanation.
      const pageHistorySummary: PageVersionHistorySummary = {
        ...versionHistory.summary,
        ...(versionHistory.postWorkLimitation
          ? { limitationNote: versionHistory.postWorkLimitation }
          : {}),
      };

      const referencingIssues = entry.referencedBy
        .map((ref) => issuesById.get(ref.issueId))
        .filter((issue): issue is ReleaseIssue => Boolean(issue));
      const activeIssues = referencingIssues.filter((issue) => issue.statusCategory !== 'done');
      const inProgressIssues = referencingIssues.filter(
        (issue) => issue.statusCategory === 'indeterminate',
      );

      const pageEvidence: EvidenceLink = {
        id: `confluence:${entry.pageId}`,
        source: 'confluence',
        type: 'confluence-page',
        label: pageTitle,
        objectKey: entry.pageId,
        url: entry.url,
        collectedAt: entry.collectedAt,
        ...(version !== undefined ? { sourceVersion: version } : {}),
      };

      const commonMeta = {
        targetId: entry.pageId,
        targetLabel: pageTitle,
        ...(version !== undefined ? { pageVersion: version } : {}),
        pageClassification: cues.classificationBasis,
        cues: cues.cues,
        versionHistory: pageHistorySummary,
      };

      let pageMatched = false;
      let pageNotEvaluated = false;

      if (cues.supersededStatus && activeIssues.length > 0) {
        pageMatched = true;
        const matchedCue = pickPrimaryCue(cues.cues, 'lifecycle-status');
        const activeKeys = activeIssues.map((issue) => issue.key);
        const evidenceLinks = [pageEvidence, ...activeIssues.map(issueEvidence)];
        const versionLabel = version !== undefined ? `v${version}` : 'version unknown';
        const modifiedLabel = modifiedIso
          ? `modified ${modifiedIso}`
          : 'modification time unavailable';
        const cueLocation = formatCueLocation(matchedCue, `status "${cues.supersededStatus}"`);
        const historySuffix = versionHistory.summary.statusTransitionNote
          ? ` ${versionHistory.summary.statusTransitionNote}`
          : '';

        const finding: RiskFinding = {
          id: `${DECISION_SUPERSEDED_RULE_ID}:${entry.pageId}`,
          ruleId: DECISION_SUPERSEDED_RULE_ID,
          type: 'decision-drift',
          severity: 'high',
          title: `Superseded or deprecated decision referenced: ${pageTitle} (${entry.pageId})`,
          explanation: `${pageTitle} (${versionLabel}, ${modifiedLabel}) carries an explicit "${cues.supersededStatus}" cue in ${cueLocation} while still referenced by unresolved release work (${activeKeys.join(', ')}).${historySuffix}`,
          evidence: evidenceLinks,
          affectedObjects: [pageTitle, ...activeKeys],
          recommendedAction: `Confirm with the decision owner whether ${activeKeys.join(', ')} should adopt the replacement decision before release.`,
          scoreImpact: DECISION_SUPERSEDED_DEDUCTION,
          detectedAt: entry.collectedAt,
        };
        evaluations.push({
          ...commonMeta,
          ruleId: DECISION_SUPERSEDED_RULE_ID,
          outcome: 'match',
          finding,
        });
      } else if (
        !cues.supersededStatus &&
        activeIssues.length > 0 &&
        (!cues.contentScanned || cues.contentTruncated)
      ) {
        pageNotEvaluated = true;
        evaluations.push({
          ...commonMeta,
          ruleId: DECISION_SUPERSEDED_RULE_ID,
          outcome: 'not-evaluated',
          reason:
            'Confluence page content was unavailable or truncated before full text could be checked for superseded status cues.',
        });
      }

      if (cues.classificationBasis !== 'unclassified' && inProgressIssues.length > 0) {
        if (version === undefined || modifiedMs === undefined || modifiedIso === undefined) {
          pageNotEvaluated = true;
          evaluations.push({
            ...commonMeta,
            ruleId: DECISION_CHANGED_AFTER_WORK_RULE_ID,
            outcome: 'not-evaluated',
            reason:
              'Confluence page version or modification timestamp is unavailable to compare against active In Progress work.',
          });
        } else if (version > 1) {
          const withTimes = inProgressIssues.map((issue) => {
            const iso = issueUpdatedIso(issue);
            return { issue, iso, ms: validIsoMs(iso) };
          });
          const changedAfterWork = withTimes.filter(
            (item) => item.ms !== undefined && modifiedMs > item.ms,
          );
          const missingTimes = withTimes.filter((item) => item.ms === undefined);

          const matches = changedAfterWork.flatMap((item) =>
            item.ms !== undefined && item.iso !== undefined
              ? [{ issue: item.issue, iso: item.iso, ms: item.ms }]
              : [],
          );
          if (matches.length > 0) {
            pageMatched = true;
            suppressedStalePageIds.push(entry.pageId);
            const matchedIssues = matches.map((item) => item.issue);
            const issueKeys = matchedIssues.map((issue) => issue.key);
            const evidenceLinks = [pageEvidence, ...matchedIssues.map(issueEvidence)];
            const classCue = pickPrimaryCue(cues.cues, 'classification');
            const cueLocation = formatCueLocation(classCue, cues.classificationBasis);

            // Each issue is compared against its own last-updated time: an issue updated between
            // two page edits only saw the later version(s), never the whole post-work sequence.
            const postWorkByIssue: PostWorkIssueVersions[] = matches.map((item) => ({
              issueKey: item.issue.key,
              issueUpdatedAt: item.iso,
              versions:
                versionHistory.postWorkCoverage === 'unavailable'
                  ? []
                  : versionHistory.postWorkVersionNumbers(item.ms),
              coverage: versionHistory.postWorkCoverage,
            }));
            const postWorkUnion = [
              ...new Set(postWorkByIssue.flatMap((item) => item.versions)),
            ].sort((a, b) => a - b);

            const issuesSentence =
              matches.length === 1
                ? `In Progress issue ${issueKeys[0]} was last updated before the page change.`
                : `In Progress issues ${joinWithAnd(issueKeys)} were last updated before the page change.`;
            const perIssueSentence = `${postWorkByIssue
              .map((item) => {
                return `${item.issueKey} last updated at ${item.issueUpdatedAt} (${describeIssuePostWorkVersions(item)})`;
              })
              .join('; ')}.`;

            const finding: RiskFinding = {
              id: `${DECISION_CHANGED_AFTER_WORK_RULE_ID}:${entry.pageId}`,
              ruleId: DECISION_CHANGED_AFTER_WORK_RULE_ID,
              type: 'decision-drift',
              severity: 'medium',
              title: `Decision or specification changed after work began: ${pageTitle} (${entry.pageId})`,
              explanation: `Explicit ${cues.classificationBasis} page ${pageTitle} reached v${version} (${modifiedIso}), classified via ${cueLocation}. ${issuesSentence} ${perIssueSentence}`,
              evidence: evidenceLinks,
              affectedObjects: [pageTitle, ...issueKeys],
              recommendedAction: `Review v${version} edits on ${pageTitle} and align implementation or acceptance criteria on ${joinWithAnd(issueKeys)}.`,
              scoreImpact: DECISION_CHANGED_AFTER_WORK_DEDUCTION,
              detectedAt: entry.collectedAt,
            };
            evaluations.push({
              ...commonMeta,
              ruleId: DECISION_CHANGED_AFTER_WORK_RULE_ID,
              versionHistory: {
                ...pageHistorySummary,
                ...(postWorkUnion.length > 0 ? { postWorkVersions: postWorkUnion } : {}),
                postWorkByIssue,
              },
              outcome: 'match',
              finding,
            });
          } else if (missingTimes.length > 0) {
            pageNotEvaluated = true;
            evaluations.push({
              ...commonMeta,
              ruleId: DECISION_CHANGED_AFTER_WORK_RULE_ID,
              outcome: 'not-evaluated',
              reason: `Referencing In Progress Jira issue (${missingTimes.map((m) => m.issue.key).join(', ')}) lacks an update timestamp.`,
            });
          }
        }
      }

      if (versionHistory.historyUnavailableReason) {
        pageNotEvaluated = true;
        evaluations.push({
          ...commonMeta,
          ruleId: DECISION_DRIFT_RULE_ID,
          outcome: 'not-evaluated',
          reason: versionHistory.historyUnavailableReason,
          basis: 'version-history',
        });
      }

      if (!pageMatched && !pageNotEvaluated) {
        evaluations.push({
          ...commonMeta,
          ruleId: DECISION_DRIFT_RULE_ID,
          outcome: 'no-match',
        });
      }
    }
  }

  const teamworkGraph = context.sources.teamworkGraph;
  if (sourceHasData(teamworkGraph)) {
    const inReleaseIds = new Set(context.issues.map((issue) => issue.id));
    const states = teamworkGraph.data.dependencyStates ?? [];
    const seenTargets = new Set<string>();

    for (const dep of states) {
      if (inReleaseIds.has(dep.targetIssueId) || seenTargets.has(dep.targetIssueId)) continue;
      seenTargets.add(dep.targetIssueId);

      const doneIssues = dep.referencedBy
        .map((ref) => issuesById.get(ref.issueId))
        .filter((issue): issue is ReleaseIssue =>
          Boolean(issue && issue.statusCategory === 'done'),
        );

      if (doneIssues.length === 0) continue;

      if (dep.state !== 'collected') {
        evaluations.push({
          ruleId: DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
          targetId: dep.targetIssueId,
          targetLabel: dep.targetKey ?? dep.targetIssueId,
          outcome: 'not-evaluated',
          reason: `Dependency blocking Done release issue (${doneIssues.map((i) => i.key).join(', ')}) was not collected from Teamwork Graph.`,
        });
        continue;
      }

      if (dep.readiness === 'unavailable') {
        evaluations.push({
          ruleId: DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
          targetId: dep.targetIssueId,
          targetLabel: dep.targetKey,
          outcome: 'not-evaluated',
          reason:
            'Dependency completion status is unavailable in Teamwork Graph for Done issue contradiction check.',
        });
        continue;
      }

      if (dep.readiness === 'not-ready') {
        const doneKeys = doneIssues.map((issue) => issue.key);
        const statusLabel = dep.statusName ?? dep.statusCategoryKey ?? 'incomplete';
        const evidenceLinks: EvidenceLink[] = [
          {
            id: `teamworkGraph:${dep.targetAri}`,
            source: 'teamwork-graph',
            type: 'dependency',
            label: dep.targetKey,
            objectKey: dep.targetKey,
            url: dep.webUrl,
            collectedAt: dep.collectedAt,
          },
          ...doneIssues.map(issueEvidence),
        ];
        const finding: RiskFinding = {
          id: `${DONE_WORK_UNREADY_DEPENDENCY_RULE_ID}:${dep.targetIssueId}`,
          ruleId: DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
          type: 'decision-drift',
          severity: 'medium',
          title: `Completed work blocked by unready dependency: ${dep.targetKey}`,
          explanation: `Release issue ${doneKeys.join(', ')} is marked Done while Teamwork Graph reports blocking dependency ${dep.targetKey} is still "${statusLabel}" (not done). Scored at 0 additional pts to avoid double-deducting dependency readiness.`,
          evidence: evidenceLinks,
          affectedObjects: [...doneKeys, dep.targetKey],
          recommendedAction: `Verify why ${doneKeys.join(', ')} reached Done while ${dep.targetKey} remains unfinished, or reopen/defer if incomplete.`,
          scoreImpact: DONE_WORK_UNREADY_DEPENDENCY_DEDUCTION,
          detectedAt: dep.collectedAt,
        };
        evaluations.push({
          ruleId: DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
          targetId: dep.targetIssueId,
          targetLabel: dep.targetKey,
          outcome: 'match',
          finding,
        });
      } else {
        evaluations.push({
          ruleId: DONE_WORK_UNREADY_DEPENDENCY_RULE_ID,
          targetId: dep.targetIssueId,
          targetLabel: dep.targetKey,
          outcome: 'no-match',
        });
      }
    }
  }

  const findings = evaluations.flatMap((item) => (item.outcome === 'match' ? [item.finding] : []));
  const notEvaluatedCount = evaluations.filter((item) => item.outcome === 'not-evaluated').length;

  return {
    evaluations,
    findings,
    suppressedStalePageIds: [...new Set(suppressedStalePageIds)],
    evaluatedCount: evaluations.length - notEvaluatedCount,
    notEvaluatedCount,
  };
}
