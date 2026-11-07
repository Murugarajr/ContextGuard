// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import { useConfluencePage } from '../../src/frontend/hooks/useConfluencePage';
import { reference, collectionFixture } from '../fixtures/confluence';
import type { ReleaseSelection } from '../../src/shared/types/release';
vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.mocked(invoke).mockReset());
afterEach(cleanup);
const release: ReleaseSelection = { kind: 'version', id: '42' };
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

describe('on-demand Confluence request generations', () => {
  it.each([
    ['PERMISSION_DENIED', 'denied'],
    ['NOT_FOUND', 'unavailable'],
    ['INVALID_INPUT', 'unavailable'],
  ])('preserves request-level %s without inferring a page access cause', async (code, status) => {
    vi.mocked(invoke).mockResolvedValue({
      ok: false,
      error: { code, message: 'Request could not be verified.' },
    });
    const { result } = renderHook(() => useConfluencePage(release, reference));
    await act(() => result.current.collect());
    expect(result.current.state).toMatchObject({ status });
    expect(result.current.state).not.toHaveProperty('result');
  });
  it('does not collect on mount and removes previous evidence as soon as refresh starts or fails', async () => {
    const fixture = await collectionFixture(),
      pending = deferred();
    vi.mocked(invoke)
      .mockResolvedValueOnce({ ok: true, data: fixture })
      .mockImplementationOnce(() => pending.promise as ReturnType<typeof invoke>);
    const { result } = renderHook(() => useConfluencePage(release, reference));
    expect(invoke).not.toHaveBeenCalled();
    expect(result.current.state).toBeUndefined();
    await act(() => result.current.collect());
    expect(result.current.state).toMatchObject({ status: 'returned', result: fixture });
    act(() => {
      void result.current.collect();
    });
    expect(result.current.state).toMatchObject({ status: 'loading' });
    expect(result.current.state).not.toHaveProperty('result');
    await act(async () => pending.reject(new Error('bridge failure')));
    expect(result.current.state).toMatchObject({ status: 'failed' });
    expect(result.current.state).not.toHaveProperty('result');
  });
  it.each(['release', 'issue', 'page', 'provenance'] as const)(
    'drops old completions when %s changes, including A → B → A reselection',
    async (kind) => {
      const pending = deferred(),
        fixture = await collectionFixture();
      vi.mocked(invoke).mockImplementationOnce(() => pending.promise as ReturnType<typeof invoke>);
      const { result, rerender } = renderHook(
        ({ selection, ref }) => useConfluencePage(selection, ref),
        { initialProps: { selection: release, ref: reference } },
      );
      act(() => {
        void result.current.collect();
      });
      rerender({
        selection: kind === 'release' ? { kind: 'version', id: '43' } : release,
        ref:
          kind === 'issue'
            ? { ...reference, source: { ...reference.source, issueId: '102', issueKey: 'PAY-2' } }
            : kind === 'page'
              ? { ...reference, pageId: '456' }
              : kind === 'provenance'
                ? {
                    ...reference,
                    occurrences: [
                      ...reference.occurrences,
                      { path: '/another', href: reference.url },
                    ],
                  }
                : reference,
      });
      expect(result.current.state).toBeUndefined();
      await act(async () => pending.resolve({ ok: true, data: fixture }));
      expect(result.current.state).toBeUndefined();
      rerender({ selection: release, ref: reference });
      expect(result.current.state).toBeUndefined();
    },
  );
  it('does not resurrect a completed result after selecting a different page and returning', async () => {
    vi.mocked(invoke).mockResolvedValue({ ok: true, data: await collectionFixture() });
    const { result, rerender } = renderHook(({ ref }) => useConfluencePage(release, ref), {
      initialProps: { ref: reference },
    });
    await act(() => result.current.collect());
    expect(result.current.state?.status).toBe('returned');
    rerender({ ref: { ...reference, pageId: '456' } });
    expect(result.current.state).toBeUndefined();
    rerender({ ref: reference });
    expect(result.current.state).toBeUndefined();
  });
  it('keeps the new selection loading when an older page completes, then shows only the new page result', async () => {
    const older = deferred(),
      newer = deferred(),
      fixture = await collectionFixture();
    vi.mocked(invoke)
      .mockImplementationOnce(() => older.promise as ReturnType<typeof invoke>)
      .mockImplementationOnce(() => newer.promise as ReturnType<typeof invoke>);
    const other = { ...reference, pageId: '456' };
    const next = { ...fixture, pageId: '456', reference: other };
    const { result, rerender } = renderHook(({ ref }) => useConfluencePage(release, ref), {
      initialProps: { ref: reference },
    });
    act(() => {
      void result.current.collect();
    });
    rerender({ ref: other });
    act(() => {
      void result.current.collect();
    });
    await act(async () => older.resolve({ ok: true, data: fixture }));
    expect(result.current.state?.status).toBe('loading');
    await act(async () => newer.resolve({ ok: true, data: next }));
    expect(result.current.state).toMatchObject({ status: 'returned', result: next });
  });
  it.each(['success', 'failure'] as const)(
    'ignores an older overlapping %s after the latest refresh result',
    async (outcome) => {
      const old = deferred(),
        latest = deferred(),
        fixture = await collectionFixture();
      vi.mocked(invoke)
        .mockImplementationOnce(() => old.promise as ReturnType<typeof invoke>)
        .mockImplementationOnce(() => latest.promise as ReturnType<typeof invoke>);
      const { result } = renderHook(() => useConfluencePage(release, reference));
      act(() => {
        void result.current.collect();
      });
      act(() => {
        void result.current.collect();
      });
      await act(async () => latest.resolve({ ok: true, data: fixture }));
      await act(async () =>
        outcome === 'success'
          ? old.resolve({ ok: true, data: { ...fixture, attemptedAt: '2000-01-01T00:00:00Z' } })
          : old.reject(new Error('Old failure')),
      );
      expect(result.current.state).toMatchObject({ status: 'returned', result: fixture });
    },
  );
  it('does not restore old success after a newer refresh failure, and ignores unmounted requests', async () => {
    const old = deferred(),
      latest = deferred(),
      fixture = await collectionFixture();
    vi.mocked(invoke)
      .mockImplementationOnce(() => old.promise as ReturnType<typeof invoke>)
      .mockImplementationOnce(() => latest.promise as ReturnType<typeof invoke>);
    const { result, unmount } = renderHook(() => useConfluencePage(release, reference));
    act(() => {
      void result.current.collect();
    });
    act(() => {
      void result.current.collect();
    });
    await act(async () => latest.reject(new Error('New failure')));
    await act(async () => old.resolve({ ok: true, data: fixture }));
    expect(result.current.state?.status).toBe('failed');
    const pending = deferred();
    vi.mocked(invoke).mockImplementationOnce(() => pending.promise as ReturnType<typeof invoke>);
    act(() => {
      void result.current.collect();
    });
    unmount();
    await act(async () => pending.resolve({ ok: true, data: fixture }));
    await waitFor(() => expect(invoke).toHaveBeenCalledTimes(3));
  });
});
