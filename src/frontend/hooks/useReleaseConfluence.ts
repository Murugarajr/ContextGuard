import { useEffect, useRef, useState } from 'react';
import { call } from '../api';
import { toConfluenceSourceResult } from '../../shared/context/releaseContext';
import type { ReleaseConfluenceResult } from '../../shared/types/confluence';
import type { ConfluenceContext, SourceResult } from '../../shared/types/context';
import type { ReleaseSelection } from '../../shared/types/release';

type State = {
  key: string;
  loading: boolean;
  result?: ReleaseConfluenceResult;
  source?: SourceResult<ConfluenceContext>;
  error?: unknown;
};

/** Explicit, bounded release-level Confluence page aggregation with stale-response protection. */
export function useReleaseConfluence(release: ReleaseSelection, resetKey: string) {
  const scopeKey = `${release.kind}:${release.id}:${resetKey}`;
  const [state, setState] = useState<State>({ key: scopeKey, loading: false });
  const generation = useRef(0);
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

  const current = state.key === scopeKey ? state : { key: scopeKey, loading: false };

  async function collect() {
    if (current.loading) return;
    const requestId = ++generation.current;
    const requestScope = scopeKey;
    setState({ key: requestScope, loading: true });
    try {
      const result = await call<ReleaseConfluenceResult>('getReleaseConfluencePages', {
        release: { kind: release.kind, id: release.id },
      });
      if (!mounted.current || generation.current !== requestId) return;
      setState({
        key: requestScope,
        loading: false,
        result,
        source: toConfluenceSourceResult(result),
      });
    } catch (error) {
      if (!mounted.current || generation.current !== requestId) return;
      setState({ key: requestScope, loading: false, error });
    }
  }

  return {
    loading: current.loading,
    result: current.result,
    source: current.source,
    error: current.error,
    collect,
  };
}
