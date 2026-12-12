import type { JiraReleaseCollector } from '../collectors/jira.collector';
import type { ConfluenceCollector } from '../collectors/confluence.collector';
import { projectFromContext } from '../permissions/accessControl';
import { AppError, safely } from '../utils/errors';
import { numericId, record, selection } from '../utils/validation';
import type { ClaimModel, ClaimModelResponse } from '../ai/claimModel';
import {
  buildClaimUserMessage,
  CLAIM_PROMPT_VERSION,
  CLAIM_SYSTEM_PROMPT,
} from '../ai/claimPrompt';
import { buildClaimInput } from '../../shared/semantic/claimInput';
import { validateClaimOutput } from '../../shared/semantic/claimSchema';
import { tierClaim } from '../../shared/semantic/claimReview';
import { RELEASE_CONFLUENCE_PAGE_CAP } from '../../shared/types/confluence';
import {
  CLAIM_LIMITS,
  type ClaimAnalysisStatus,
  type PageClaimResult,
} from '../../shared/types/semanticClaims';

type Request = { payload: unknown; context: unknown };

function expectedVersion(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 1)
    throw new AppError(
      'INVALID_INPUT',
      'The collected page version is invalid. Collect Confluence again.',
    );
  return value as number;
}

/**
 * Log fields describing how the model call ended. Closed codes and counts only, for logs and
 * internal telemetry: never returned to the browser, never page/issue text or model output.
 * - `stop`: `normal` | `length` (output token cap reached) | `other` (unrecognised or missing
 *   finish reason) | `timeout` | `rate-limited` | `unavailable`
 * - `timeout`: `app` (the 20 s ContextGuard timer) or `upstream` (HTTP 408/504 from Forge LLMs)
 */
type ModelTelemetry = Record<string, string | number>;

/** Closed codes and counts only: never page/issue text, titles, IDs, prompts or model output. */
function logOutcome(
  result: PageClaimResult,
  startedAt: number,
  extra: Record<string, string | number> = {},
) {
  console.info(
    JSON.stringify({
      event: 'semantic_claims',
      state: result.state,
      ...('reason' in result ? { reason: result.reason } : {}),
      ...extra,
      ms: Date.now() - startedAt,
    }),
  );
}

type TimedResponse = { response: ClaimModelResponse; telemetry: ModelTelemetry };

async function completeWithTimeout(
  model: ClaimModel,
  system: string,
  user: string,
): Promise<TimedResponse> {
  const modelStartedAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let appTimeout = false;
  const timeout = new Promise<ClaimModelResponse>((resolve) => {
    timer = setTimeout(() => {
      appTimeout = true;
      resolve({ state: 'unavailable', reason: 'model-timeout' });
    }, CLAIM_LIMITS.modelTimeoutMs);
  });
  try {
    const response = await Promise.race([
      model
        .complete({
          system,
          user,
          maxOutputTokens: CLAIM_LIMITS.maxOutputTokens,
          timeoutMs: CLAIM_LIMITS.modelTimeoutMs,
        })
        .catch((): ClaimModelResponse => ({ state: 'unavailable', reason: 'model-unavailable' })),
      timeout,
    ]);
    const telemetry: ModelTelemetry = { modelMs: Date.now() - modelStartedAt };
    if (response.state === 'completed') {
      telemetry.stop = response.finish === 'stop' ? 'normal' : response.finish;
      telemetry.outputChars = response.text.length;
      if (response.outputTokens !== undefined) telemetry.outputTokens = response.outputTokens;
    } else if (response.reason === 'model-timeout') {
      telemetry.stop = 'timeout';
      telemetry.timeout = appTimeout ? 'app' : 'upstream';
    } else if (response.reason === 'model-rate-limited') telemetry.stop = 'rate-limited';
    else if (response.reason === 'model-unavailable') telemetry.stop = 'unavailable';
    return { response, telemetry };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Opt-in semantic claim extraction for ONE already-referenced page per call.
 *
 * The browser sends only `{ release, pageId, expectedVersion }`. The project comes from the Forge
 * context; the page must be one of the release's collected references (within the page cap); the
 * page is re-read as the invoking user with the same fixed routes as "Collect Confluence", and must
 * still be at `expectedVersion`. Results are returned, never stored, and never scored.
 */
export function createSemanticClaimHandlers(
  collector: JiraReleaseCollector,
  confluence: ConfluenceCollector,
  model: ClaimModel,
) {
  return {
    getClaimAnalysisStatus: (request: Request) =>
      safely(async (): Promise<ClaimAnalysisStatus> => {
        projectFromContext(request.context);
        return model.configured
          ? { state: 'configured', modelLabel: model.label, promptVersion: CLAIM_PROMPT_VERSION }
          : { state: 'not-configured', promptVersion: CLAIM_PROMPT_VERSION };
      }),

    analyzeDecisionClaims: (request: Request) =>
      safely(async (): Promise<PageClaimResult> => {
        const startedAt = Date.now();
        const projectId = projectFromContext(request.context);
        const input = record(request.payload);
        const release = selection(input.release);
        const pageId = numericId(input.pageId);
        const version = expectedVersion(input.expectedVersion);

        // Fail closed before reading anything when no model is approved and configured.
        if (!model.configured) {
          const result: PageClaimResult = { state: 'not-configured' };
          logOutcome(result, startedAt);
          return result;
        }

        const refs = await collector.releaseReferences(projectId, release, {
          claimIssueFacts: true,
        });
        if (refs.state !== 'completed') {
          const result: PageClaimResult = { state: 'not-evaluated', pageId, reason: refs.state };
          logOutcome(result, startedAt);
          return result;
        }
        const index = refs.candidates.findIndex((candidate) => candidate.pageId === pageId);
        if (index < 0)
          throw new AppError('NOT_FOUND', 'This page is not referenced by issues in this release.');
        if (index >= RELEASE_CONFLUENCE_PAGE_CAP)
          throw new AppError('INVALID_INPUT', 'This page is beyond the Confluence collection cap.');
        const candidate = refs.candidates[index]!;

        const collection = await confluence.collect(
          candidate.reference,
          refs.origin,
          record(request.context).cloudId,
        );
        if (collection.page.state !== 'available') {
          const result: PageClaimResult = {
            state: 'not-evaluated',
            pageId,
            reason: 'page-unavailable',
            detail: collection.page.reason,
          };
          logOutcome(result, startedAt);
          return result;
        }
        const data = collection.page.data;
        const currentVersion = data.version.state === 'available' ? data.version.value : 0;
        if (currentVersion !== version) {
          const result: PageClaimResult = {
            state: 'stale-collection',
            pageId,
            expectedVersion: version,
            currentVersion,
          };
          logOutcome(result, startedAt);
          return result;
        }

        const facts = refs.claimIssueFacts ?? new Map();
        const built = buildClaimInput({
          pageId,
          pageUrl: collection.url,
          data,
          labels: collection.labels,
          versions: collection.versions,
          issues: candidate.referencedBy.flatMap((ref) => {
            const fact = facts.get(ref.issueId);
            return fact ? [fact] : [];
          }),
          jiraHasMore: refs.jiraHasMore,
          jiraDescriptionsPartial: refs.jiraDescriptionsPartial,
        });
        if (built.state !== 'ready') {
          const result: PageClaimResult = { state: 'not-evaluated', pageId, reason: built.reason };
          logOutcome(result, startedAt);
          return result;
        }
        const claimInput = built.input;
        const page = {
          pageId,
          pageVersion: claimInput.pageVersion,
          pageTitle: claimInput.pageTitle,
          pageUrl: claimInput.pageUrl,
        };

        const { response, telemetry } = await completeWithTimeout(
          model,
          CLAIM_SYSTEM_PROMPT,
          buildClaimUserMessage(claimInput),
        );
        const segments = claimInput.disclosure.segmentCount;
        const analyzedAt = new Date().toISOString();
        const meta = { analyzedAt, promptVersion: CLAIM_PROMPT_VERSION, modelLabel: model.label };
        if (response.state === 'unavailable') {
          const result: PageClaimResult =
            response.reason === 'not-configured'
              ? { state: 'not-configured' }
              : { state: 'not-evaluated', pageId, reason: response.reason };
          logOutcome(result, startedAt, { segments, ...telemetry });
          return result;
        }
        // Fail closed: a length cut or an unrecognised finish reason discards the whole output.
        // The distinction is logged (`stop`) but the browser only ever sees `output-incomplete`.
        if (response.finish !== 'stop') {
          const result: PageClaimResult = {
            state: 'rejected-output',
            ...page,
            ...meta,
            input: claimInput.disclosure,
            reason: 'output-incomplete',
          };
          logOutcome(result, startedAt, { segments, ...telemetry });
          return result;
        }

        const validation = validateClaimOutput(response.text, claimInput);
        if (validation.state === 'rejected') {
          const result: PageClaimResult = {
            state: 'rejected-output',
            ...page,
            ...meta,
            input: claimInput.disclosure,
            reason: validation.reason,
          };
          logOutcome(result, startedAt, { segments, ...telemetry });
          return result;
        }
        const result: PageClaimResult = {
          state: 'completed',
          ...page,
          ...meta,
          input: claimInput.disclosure,
          claims: validation.claims.map((claim) => tierClaim(claim, claimInput)),
          rejectedClaims: validation.rejected,
        };
        logOutcome(result, startedAt, {
          segments,
          ...telemetry,
          claims: result.claims.length,
          rejected: Object.values(validation.rejected).reduce((total, count) => total + count, 0),
        });
        return result;
      }),
  };
}
