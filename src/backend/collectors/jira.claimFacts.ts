import { extractAcceptanceCriteria, extractJiraText } from '../../shared/context/adfText';
import type { JiraTextOptions } from '../../shared/context/adfText';
import type { ClaimIssueFacts } from '../../shared/semantic/claimInput';
import type { ReleaseIssue } from '../../shared/types/release';
import type { JiraIssueData } from './jira.types';

/** Mentions become `[person]` and code blocks are dropped: the claim-only extraction variant. */
const CLAIM_TEXT_OPTIONS: JiraTextOptions = { mentions: 'placeholder', codeBlocks: 'omit' };

/**
 * Issue fields allowed into semantic claim extraction: summary, status and the explicit
 * "Acceptance criteria" section. Never the assignee, reporter, comments or other description text.
 */
export function claimIssueFacts(raw: JiraIssueData, normalized: ReleaseIssue): ClaimIssueFacts {
  const fields = raw.fields as Record<string, unknown>;
  const present = Object.hasOwn(fields, 'description');
  const description = extractJiraText(fields.description, present, undefined, CLAIM_TEXT_OPTIONS);
  const criteria = extractAcceptanceCriteria(fields.description, description, CLAIM_TEXT_OPTIONS);
  return {
    issueId: normalized.id,
    issueKey: normalized.key,
    issueUrl: normalized.url,
    summary: normalized.summary,
    status: normalized.status,
    ...(normalized.statusCategory ? { statusCategory: normalized.statusCategory } : {}),
    acceptanceCriteria:
      criteria.state === 'available'
        ? { state: 'available', text: criteria.text }
        : { state: criteria.state === 'unavailable' ? 'unavailable' : 'not-found' },
  };
}
