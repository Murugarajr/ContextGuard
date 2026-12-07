import { useEffect, useRef, useState } from 'react';
import { call } from '../api';
import { toTeamworkGraphSourceResult } from '../../shared/context/releaseContext';
import type { GraphContext, SourceResult } from '../../shared/types/context';
import type { ReleaseDependencyResult } from '../../shared/types/dependency';
import type { ReleaseSelection } from '../../shared/types/release';

type DependencyState = {
  key: string;
  loading: boolean;
  result?: ReleaseDependencyResult;
  error?: unknown;
};

/**
 * Loads bounded Teamwork Graph dependency readiness for the selected release only when explicitly triggered.
 */
export function useReleaseDependencies(release: ReleaseSelection | undefined, resetKey = '') {
  const [state, setState] = useState<DependencyState>({ key: '', loading: false });
  const generation = useRef(0);
  const scopeKey = release ? `${release.kind}:${release.id}:${resetKey}` : '';

  useEffect(() => {
    const gen = generation;
    return () => {
      gen.current += 1;
    };
  }, [scopeKey]);

  const current = state.key === scopeKey ? state : undefined;

  async function collect() {
    if (!release || current?.loading) return;
    const requestId = ++generation.current;
    setState({ key: scopeKey, loading: true, result: current?.result });
    try {
      const result = await call<ReleaseDependencyResult>('getReleaseDependencies', {
        release: { kind: release.kind, id: release.id },
      });
      if (generation.current !== requestId) return;
      setState({ key: scopeKey, loading: false, result });
    } catch (error: unknown) {
      if (generation.current !== requestId) return;
      setState({ key: scopeKey, loading: false, result: current?.result, error });
    }
  }

  const source: SourceResult<GraphContext> | undefined = current?.result
    ? toTeamworkGraphSourceResult(current.result)
    : undefined;

  return {
    loading: current?.loading ?? false,
    result: current?.result,
    source,
    error: current?.error,
    collect,
  };
}
