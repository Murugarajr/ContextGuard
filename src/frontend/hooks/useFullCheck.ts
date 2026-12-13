import { useEffect, useRef, useState } from 'react';
import { MAX_JIRA_PAGES_FOR_DEPENDENCIES } from '../../shared/types/dependency';
import type { useReleaseConfluence } from './useReleaseConfluence';
import type { useReleaseContext } from './useReleaseContext';
import type { useReleaseDependencies } from './useReleaseDependencies';

const SOURCES = 'sources';

type Source = { loading: boolean; source?: unknown; error?: unknown };
const settled = (source: Source): boolean =>
  !source.loading && (source.source !== undefined || source.error != null);

/**
 * One click for the complete check: reads the release's issues again, then its Confluence pages and
 * cross-release dependencies together. It reads as many issue pages as the Rovo action, so both
 * give the same score. Nothing runs until the user asks.
 *
 * Reading the issues again clears both other sources, so progress follows from their state. A
 * source that fails counts as settled: it is reported as a gap, never retried in a loop.
 */
export function useFullCheck(
  context: ReturnType<typeof useReleaseContext>,
  confluence: ReturnType<typeof useReleaseConfluence>,
  dependencies: ReturnType<typeof useReleaseDependencies>,
) {
  /** The current run's number, or 0 when no run is shown. */
  const [run, setRun] = useState(0);
  const runs = useRef(0);
  /** The last step started. Numbers and names only: React may rebuild the issue data object. */
  const started = useRef({ run: 0, step: '' });
  const { data } = context;

  const issuesSettled = run > 0 && !context.loading && !context.loadingMore;
  const needsMoreIssues =
    issuesSettled &&
    context.error == null &&
    data?.nextPageToken !== undefined &&
    data.coverage.pagesRetrieved < MAX_JIRA_PAGES_FOR_DEPENDENCIES;
  const issuesRead = issuesSettled && !needsMoreIssues;
  // Without issues there is nothing to collect; the panel already shows the error or empty state.
  const collectable = issuesRead && data !== undefined && data.issues.length > 0;
  const finished = collectable && settled(confluence) && settled(dependencies);

  // No dependency list: each step must use the callbacks from the render that made it due. The ref
  // makes each step start once, and nothing starts after the sources. The loading flags can't do
  // that: React may show one source's result before it applies the other's loading state.
  useEffect(() => {
    if (!needsMoreIssues && !collectable) return;
    const step = needsMoreIssues ? `after page ${data?.coverage.pagesRetrieved}` : SOURCES;
    const last = started.current;
    if (last.run === run && (last.step === SOURCES || last.step === step)) return;
    started.current = { run, step };
    if (step !== SOURCES) {
      void context.loadMore();
      return;
    }
    void confluence.collect();
    void dependencies.collect();
  });

  return {
    running: run > 0 && !finished && !(issuesRead && !collectable),
    collecting: collectable && !finished,
    finished,
    start: () => {
      runs.current += 1;
      setRun(runs.current);
      context.refresh();
    },
    /** Call when evidence is replaced another way, so this run is no longer shown as current. */
    reset: () => setRun(0),
  };
}
