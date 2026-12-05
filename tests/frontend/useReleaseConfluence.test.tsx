// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import { useReleaseConfluence } from '../../src/frontend/hooks/useReleaseConfluence';

vi.mock('@forge/bridge', () => ({
  invoke: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const release = { kind: 'version' as const, id: '42' };

describe('useReleaseConfluence', () => {
  it('collects explicitly, converts to SourceResult, and resets on release or refresh key change', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({
      ok: true,
      data: {
        state: 'completed',
        collectedAt: '2026-12-05T12:00:00.000Z',
        totalReferences: 0,
        fetchedCount: 0,
        cappedCount: 0,
        pageStates: [],
        jiraHasMore: false,
        jiraDescriptionsPartial: false,
      },
    });

    const { result, rerender } = renderHook(({ sel, key }) => useReleaseConfluence(sel, key), {
      initialProps: { sel: release, key: 't1' },
    });

    expect(result.current.source).toBeUndefined();
    expect(invoke).not.toHaveBeenCalled();

    await act(async () => {
      await result.current.collect();
    });

    expect(invoke).toHaveBeenCalledWith('getReleaseConfluencePages', { release });
    expect(result.current.source).toMatchObject({ state: 'available' });

    rerender({ sel: release, key: 't2' });
    expect(result.current.source).toBeUndefined();
  });

  it('drops stale responses that resolve after a refresh resets the scope key', async () => {
    let resolve!: (value: unknown) => void;
    vi.mocked(invoke).mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolve = res;
        }),
    );

    const { result, rerender } = renderHook(({ sel, key }) => useReleaseConfluence(sel, key), {
      initialProps: { sel: release, key: 't1' },
    });

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.collect();
    });
    expect(result.current.loading).toBe(true);

    rerender({ sel: release, key: 't2' });
    expect(result.current.loading).toBe(false);

    await act(async () => {
      resolve({
        ok: true,
        data: {
          state: 'completed',
          collectedAt: '2026-12-05T12:00:00.000Z',
          totalReferences: 0,
          fetchedCount: 0,
          cappedCount: 0,
          pageStates: [],
          jiraHasMore: false,
          jiraDescriptionsPartial: false,
        },
      });
      await pending;
    });

    expect(result.current.source).toBeUndefined();
  });
});
