import { useEffect, useState } from 'react';
import { call } from '../api';
import type { ClaimAnalysisStatus } from '../../shared/types/semanticClaims';

/**
 * Whether the backend allows the AI section. Asked once, after Confluence pages are first collected,
 * because there is nothing to analyze before that. It stays false if the check fails.
 */
export function useAiPanelAvailable(pagesCollected: boolean): boolean {
  const [available, setAvailable] = useState(false);
  const [asked, setAsked] = useState(false);
  if (pagesCollected && !asked) setAsked(true);
  useEffect(() => {
    if (!asked) return;
    let active = true;
    call<ClaimAnalysisStatus>('getClaimAnalysisStatus')
      .then((status) => {
        if (active) setAvailable(status.state === 'configured');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [asked]);
  return available;
}
