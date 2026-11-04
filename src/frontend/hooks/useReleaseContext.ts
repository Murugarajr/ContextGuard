import { useEffect, useRef, useState } from 'react';
import { call } from '../api';
import type { ReleaseIssuesPage, ReleaseSelection } from '../../shared/types/release';

type RequestState = {
  key: string;
  data?: ReleaseIssuesPage;
  error?: unknown;
  loadingMore: boolean;
};

export function useReleaseContext(release: ReleaseSelection | undefined) {
  const [state, setState] = useState<RequestState>({ key: '', loadingMore: false });
  const [revision, setRevision] = useState(0);
  const generation = useRef<{ active: boolean }>();
  const kind = release?.kind;
  const id = release?.id;
  const requestKey = `${kind ?? ''}:${id ?? ''}:${revision}`;
  const currentState = state.key === requestKey ? state : undefined;

  useEffect(() => {
    if (!kind || !id) return;
    const current = { active: true };
    generation.current = current;
    call<ReleaseIssuesPage>('getReleaseIssues', { release: { kind, id } })
      .then((data) => {
        if (current.active) setState({ key: requestKey, data, loadingMore: false });
      })
      .catch((error: unknown) => {
        if (current.active) setState({ key: requestKey, error, loadingMore: false });
      });
    return () => {
      current.active = false;
    };
  }, [kind, id, requestKey]);

  async function loadMore() {
    const data = currentState?.data;
    if (!data?.nextPageToken || currentState?.loadingMore || !release) return;
    const current = generation.current;
    setState((previous) => ({ ...previous, loadingMore: true, error: undefined }));
    try {
      const page = await call<ReleaseIssuesPage>('getReleaseIssues', {
        release,
        nextPageToken: data.nextPageToken,
      });
      if (!current?.active) return;
      setState((previous) => {
        const issues = [
          ...new Map(
            [...(previous.data?.issues ?? []), ...page.issues].map((issue) => [issue.id, issue]),
          ).values(),
        ];
        return {
          key: requestKey,
          loadingMore: false,
          data: {
            ...page,
            issues,
            coverage: {
              ...page.coverage,
              startedFromFirstPage: data.coverage.startedFromFirstPage,
              pagesRetrieved: data.coverage.pagesRetrieved + page.coverage.pagesRetrieved,
              uniqueIssuesLoaded: issues.length,
              firstCollectedAt: data.coverage.firstCollectedAt,
            },
          },
        };
      });
    } catch (error) {
      if (current?.active) setState((previous) => ({ ...previous, error, loadingMore: false }));
    }
  }

  return {
    data: currentState?.data,
    error: currentState?.error,
    loading: Boolean(release && !currentState),
    loadingMore: currentState?.loadingMore ?? false,
    loadMore,
    refresh: () => setRevision((value) => value + 1),
  };
}
