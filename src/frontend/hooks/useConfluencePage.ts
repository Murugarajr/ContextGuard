import { useEffect, useMemo, useRef, useState } from 'react';
import { call, ClientError } from '../api';
import type { DescriptionReference } from '../../shared/types/description';
import type { ReleaseSelection } from '../../shared/types/release';
import type { ConfluenceCollection } from '../../shared/types/confluence';

type SelectionKey = { signature: string };
type State =
  | { key: SelectionKey; status: 'loading' }
  | { key: SelectionKey; status: 'returned'; result: ConfluenceCollection }
  | { key: SelectionKey; status: 'failed' | 'denied' | 'unavailable' };

/** Explicit requests only. Every refresh replaces old evidence; stale completions are ignored. */
export function useConfluencePage(release: ReleaseSelection, reference: DescriptionReference) {
  const signature = JSON.stringify([release.kind, release.id, reference]);
  // A -> B -> A creates a new identity too; old evidence must not reappear on reselection.
  const key = useMemo(() => ({ signature }), [signature]);
  const generation = useRef(0);
  const [state, setState] = useState<State>();
  useEffect(
    () => () => {
      generation.current++;
    },
    [key],
  );
  async function collect() {
    const current = ++generation.current;
    setState({ key, status: 'loading' });
    try {
      const result = await call<ConfluenceCollection>('getConfluencePage', {
        release: { kind: release.kind, id: release.id },
        issueId: reference.source.issueId,
        pageId: reference.pageId,
      });
      if (
        result.pageId !== reference.pageId ||
        (result.reference && result.reference.source.issueId !== reference.source.issueId)
      )
        throw new Error('Mismatched selection');
      if (generation.current === current) setState({ key, status: 'returned', result });
    } catch (error) {
      const status =
        error instanceof ClientError && error.code === 'PERMISSION_DENIED'
          ? 'denied'
          : error instanceof ClientError && ['NOT_FOUND', 'INVALID_INPUT'].includes(error.code)
            ? 'unavailable'
            : 'failed';
      if (generation.current === current) setState({ key, status });
    }
  }
  return { state: state?.key === key ? state : undefined, collect };
}
