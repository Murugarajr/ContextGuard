// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import { useReleaseContext } from '../../src/frontend/hooks/useReleaseContext';
import { blockerContext, blockerIssue } from '../fixtures/releaseContext';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(invoke).mockReset();
});
afterEach(cleanup);

function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const latest = {
  ...blockerContext,
  issues: [{ ...blockerIssue, summary: 'Latest observation' }],
  collectedAt: '2026-11-04T16:30:00.000Z',
};

describe('same-release request generations', () => {
  it.each(['success', 'failure'] as const)(
    'an older overlapping refresh %s cannot replace the newest result',
    async (outcome) => {
      const older = deferred();
      const newer = deferred();
      vi.mocked(invoke)
        .mockResolvedValueOnce({ ok: true, data: blockerContext })
        .mockImplementationOnce(() => older.promise as ReturnType<typeof invoke>)
        .mockImplementationOnce(() => newer.promise as ReturnType<typeof invoke>);
      const { result } = renderHook(() => useReleaseContext(blockerContext.release));
      await waitFor(() => expect(result.current.data).toEqual(blockerContext));
      act(() => result.current.refresh());
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
      act(() => result.current.refresh());
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3));
      await act(async () => newer.resolve({ ok: true, data: latest }));
      expect(result.current.data).toEqual(latest);
      await act(async () =>
        outcome === 'success'
          ? older.resolve({ ok: true, data: blockerContext })
          : older.reject(new Error('Old failure')),
      );
      expect(result.current.data).toEqual(latest);
      expect(result.current.error).toBeUndefined();
    },
  );

  it('a late initial response cannot overwrite a same-release refresh', async () => {
    const first = deferred();
    vi.mocked(invoke)
      .mockImplementationOnce(() => first.promise as ReturnType<typeof invoke>)
      .mockResolvedValueOnce({ ok: true, data: latest });
    const { result } = renderHook(() => useReleaseContext(blockerContext.release));
    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.data).toEqual(latest));
    await act(async () => first.resolve({ ok: true, data: blockerContext }));
    expect(result.current.data).toEqual(latest);
  });

  it.each(['success', 'failure'] as const)(
    'a prior pagination %s cannot restore evidence after refresh failure',
    async (outcome) => {
      const page = deferred();
      const firstPage = {
        ...blockerContext,
        nextPageToken: 'next',
        coverage: { ...blockerContext.coverage, hasMore: true },
      };
      vi.mocked(invoke)
        .mockResolvedValueOnce({ ok: true, data: firstPage })
        .mockImplementationOnce(() => page.promise as ReturnType<typeof invoke>)
        .mockResolvedValueOnce({
          ok: false,
          error: { code: 'UPSTREAM_ERROR', message: 'New refresh failed.' },
        });
      const { result } = renderHook(() => useReleaseContext(blockerContext.release));
      await waitFor(() => expect(result.current.data).toEqual(firstPage));
      act(() => {
        void result.current.loadMore();
      });
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
      act(() => result.current.refresh());
      await waitFor(() => expect(result.current.error).toBeTruthy());
      await act(async () =>
        outcome === 'success'
          ? page.resolve({ ok: true, data: latest })
          : page.reject(new Error('Old page failed')),
      );
      expect(result.current.data).toBeUndefined();
      expect(result.current.error).toMatchObject({ message: 'New refresh failed.' });
    },
  );

  it.each(['success', 'failure'] as const)(
    'a prior pagination %s cannot append to a newer successful refresh',
    async (outcome) => {
      const page = deferred();
      vi.mocked(invoke)
        .mockResolvedValueOnce({
          ok: true,
          data: {
            ...blockerContext,
            nextPageToken: 'next',
            coverage: { ...blockerContext.coverage, hasMore: true },
          },
        })
        .mockImplementationOnce(() => page.promise as ReturnType<typeof invoke>)
        .mockResolvedValueOnce({ ok: true, data: latest });
      const { result } = renderHook(() => useReleaseContext(blockerContext.release));
      await waitFor(() => expect(result.current.data).toBeTruthy());
      act(() => {
        void result.current.loadMore();
      });
      await waitFor(() => expect(invoke).toHaveBeenCalledTimes(2));
      act(() => result.current.refresh());
      await waitFor(() => expect(result.current.data).toEqual(latest));
      await act(async () =>
        outcome === 'success'
          ? page.resolve({ ok: true, data: blockerContext })
          : page.reject(new Error('Old page failed')),
      );
      expect(result.current.data).toEqual(latest);
      expect(result.current.data?.coverage.pagesRetrieved).toBe(1);
      expect(result.current.error).toBeUndefined();
    },
  );
});
