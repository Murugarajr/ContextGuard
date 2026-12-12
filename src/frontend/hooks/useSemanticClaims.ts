import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { call, errorMessage } from '../api';
import type { ReleaseConfluenceResult } from '../../shared/types/confluence';
import type { ReleaseSelection } from '../../shared/types/release';
import type { ClaimAnalysisStatus, PageClaimResult } from '../../shared/types/semanticClaims';

export type ClaimPageRequest = { pageId: string; expectedVersion: number };

export type PageRun =
  | { state: 'queued' }
  | { state: 'analyzing' }
  | { state: 'done'; result: PageClaimResult }
  | { state: 'error'; message: string }
  | { state: 'cancelled' };

export type ClaimReview = 'reviewed' | 'dismissed';

type StatusState =
  | { state: 'idle' }
  | { state: 'checking' }
  | { state: 'ready'; status: ClaimAnalysisStatus }
  | { state: 'error'; message: string };

type State = {
  key: string;
  releaseKey: string;
  /**
   * True when results from an earlier run were cleared because the evidence they were derived
   * from changed (Jira or Confluence re-collection, page set or page version) within the same
   * release. Drives a disclosure only; nothing is re-analyzed.
   */
  evidenceChanged: boolean;
  disclosureOpen: boolean;
  status: StatusState;
  running: boolean;
  order: string[];
  runs: Record<string, PageRun>;
  /** Session-only review marks; never sent to the backend or stored. */
  reviews: Record<string, ClaimReview>;
};

const initial = (key: string, releaseKey: string, evidenceChanged = false): State => ({
  key,
  releaseKey,
  evidenceChanged,
  disclosureOpen: false,
  status: { state: 'idle' },
  running: false,
  order: [],
  runs: {},
  reviews: {},
});

/**
 * Fingerprint of the collected Confluence evidence that semantic results are derived from: the
 * collection outcome and time, and every referenced page with its state and version. Any refresh
 * or re-collection (including one in progress, when no result is held), a change to the page set,
 * or a page version change yields a different key. Pure; never calls the backend.
 */
export function claimEvidenceKey(confluence: ReleaseConfluenceResult | undefined): string {
  if (!confluence) return 'none';
  if (!('pageStates' in confluence)) return `${confluence.state}@${confluence.attemptedAt}`;
  const at = confluence.state === 'completed' ? confluence.collectedAt : confluence.attemptedAt;
  const pages = confluence.pageStates
    .map((page) => {
      if (page.state !== 'collected') return `${page.pageId}:${page.state}`;
      const version = page.data.version;
      return `${page.pageId}:collected:${version.state === 'available' ? version.value : '?'}`;
    })
    .sort();
  return JSON.stringify([confluence.state, at, pages]);
}

/**
 * Explicit, user-triggered semantic claim analysis. Nothing is requested on mount, on release
 * change or on evidence change; the status check runs only when the user opens the disclosure, and
 * pages are analyzed one resolver call at a time after confirmation. Results, progress and
 * session-only review marks are cleared outright whenever the release or the evidence key changes;
 * a response still in flight is discarded and no further page is sent.
 */
export function useSemanticClaims(
  release: ReleaseSelection,
  resetKey: string,
  evidenceKey: string,
) {
  const releaseKey = `${release.kind}:${release.id}`;
  const scopeKey = JSON.stringify([releaseKey, resetKey, evidenceKey]);
  const fresh = (previous: State): State =>
    previous.key === scopeKey
      ? previous
      : initial(
          scopeKey,
          releaseKey,
          previous.releaseKey === releaseKey &&
            (previous.order.length > 0 || previous.evidenceChanged),
        );
  const [state, setState] = useState<State>(() => initial(scopeKey, releaseKey));
  const generation = useRef(0);
  const cancelRequested = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Layout effect: the bump lands at commit, before any in-flight response is processed, so a
  // response that resolves just after an evidence change can neither render nor send the next page.
  useLayoutEffect(() => {
    const ref = generation;
    return () => {
      ref.current++;
    };
  }, [scopeKey]);

  const current = fresh(state);
  // Commit the reset, so returning to an earlier release or evidence key (A → B → A) cannot bring
  // back results from before the change. React's documented pattern for state derived from props.
  if (current !== state) setState(current);
  const update = (requestId: number, change: (previous: State) => State) => {
    if (!mounted.current || generation.current !== requestId) return;
    setState((previous) => (previous.key === scopeKey ? change(previous) : previous));
  };

  async function openDisclosure() {
    const requestId = generation.current;
    setState({ ...current, disclosureOpen: true });
    if (current.status.state === 'checking' || current.status.state === 'ready') return;
    update(requestId, (previous) => ({ ...previous, status: { state: 'checking' } }));
    try {
      const status = await call<ClaimAnalysisStatus>('getClaimAnalysisStatus');
      update(requestId, (previous) => ({ ...previous, status: { state: 'ready', status } }));
    } catch (error) {
      update(requestId, (previous) => ({
        ...previous,
        status: { state: 'error', message: errorMessage(error) },
      }));
    }
  }

  function closeDisclosure() {
    setState({ ...current, disclosureOpen: false });
  }

  async function run(pages: readonly ClaimPageRequest[]) {
    if (current.running || pages.length === 0) return;
    const requestId = generation.current;
    cancelRequested.current = false;
    setState({
      ...current,
      disclosureOpen: false,
      evidenceChanged: false,
      running: true,
      order: pages.map((page) => page.pageId),
      runs: Object.fromEntries(pages.map((page) => [page.pageId, { state: 'queued' } as PageRun])),
      reviews: {},
    });
    for (const page of pages) {
      if (cancelRequested.current) {
        update(requestId, (previous) => ({
          ...previous,
          runs: { ...previous.runs, [page.pageId]: { state: 'cancelled' } },
        }));
        continue;
      }
      update(requestId, (previous) => ({
        ...previous,
        runs: { ...previous.runs, [page.pageId]: { state: 'analyzing' } },
      }));
      let outcome: PageRun;
      try {
        const result = await call<PageClaimResult>('analyzeDecisionClaims', {
          release: { kind: release.kind, id: release.id },
          pageId: page.pageId,
          expectedVersion: page.expectedVersion,
        });
        outcome = { state: 'done', result };
        // Fail closed: if no model is configured, do not keep calling for the remaining pages.
        if (result.state === 'not-configured') cancelRequested.current = true;
      } catch (error) {
        outcome = { state: 'error', message: errorMessage(error) };
      }
      if (generation.current !== requestId) return;
      update(requestId, (previous) => ({
        ...previous,
        runs: { ...previous.runs, [page.pageId]: outcome },
      }));
    }
    update(requestId, (previous) => ({ ...previous, running: false }));
  }

  function cancel() {
    cancelRequested.current = true;
  }

  function setReview(claimKey: string, review: ClaimReview | undefined) {
    setState((previous) => {
      const base = fresh(previous);
      const reviews = { ...base.reviews };
      if (review) reviews[claimKey] = review;
      else delete reviews[claimKey];
      return { ...base, reviews };
    });
  }

  return { ...current, openDisclosure, closeDisclosure, run, cancel, setReview };
}
