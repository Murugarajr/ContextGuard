import { useEffect, useRef, useState } from 'react';
import { call, errorMessage } from '../api';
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
  disclosureOpen: boolean;
  status: StatusState;
  running: boolean;
  order: string[];
  runs: Record<string, PageRun>;
  /** Session-only review marks; never sent to the backend or stored. */
  reviews: Record<string, ClaimReview>;
};

const initial = (key: string): State => ({
  key,
  disclosureOpen: false,
  status: { state: 'idle' },
  running: false,
  order: [],
  runs: {},
  reviews: {},
});

/**
 * Explicit, user-triggered semantic claim analysis. Nothing is requested on mount or on release
 * change; the status check runs only when the user opens the disclosure, and pages are analyzed
 * one resolver call at a time after confirmation. Everything resets when the release changes.
 */
export function useSemanticClaims(release: ReleaseSelection, resetKey: string) {
  const scopeKey = `${release.kind}:${release.id}:${resetKey}`;
  const [state, setState] = useState<State>(() => initial(scopeKey));
  const generation = useRef(0);
  const cancelRequested = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    const ref = generation;
    return () => {
      ref.current++;
    };
  }, [scopeKey]);

  const current = state.key === scopeKey ? state : initial(scopeKey);
  const update = (requestId: number, change: (previous: State) => State) => {
    if (!mounted.current || generation.current !== requestId) return;
    setState((previous) => change(previous.key === scopeKey ? previous : initial(scopeKey)));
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
      const base = previous.key === scopeKey ? previous : initial(scopeKey);
      const reviews = { ...base.reviews };
      if (review) reviews[claimKey] = review;
      else delete reviews[claimKey];
      return { ...base, reviews };
    });
  }

  return { ...current, openDisclosure, closeDisclosure, run, cancel, setReview };
}
