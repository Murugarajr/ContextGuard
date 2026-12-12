// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { invoke } from '@forge/bridge';
import { useAiPanelAvailable } from '../../src/frontend/hooks/useAiPanelAvailable';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const render = (collected: boolean) =>
  renderHook(({ value }) => useAiPanelAvailable(value), { initialProps: { value: collected } });
const answer = (state: string) =>
  vi.mocked(invoke).mockResolvedValue({ ok: true, data: { state, promptVersion: 'v' } });

describe('useAiPanelAvailable', () => {
  it('asks once, after pages are collected, and stays on through a refresh', async () => {
    answer('configured');
    const hook = render(false);
    expect(invoke).not.toHaveBeenCalled();
    hook.rerender({ value: true });
    await waitFor(() => expect(hook.result.current).toBe(true));
    hook.rerender({ value: false });
    hook.rerender({ value: true });
    expect(hook.result.current).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('getClaimAnalysisStatus', {});
  });

  it('stays off when AI is not configured, as in production', async () => {
    answer('not-configured');
    const hook = render(true);
    await act(async () => {});
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(hook.result.current).toBe(false);
  });

  it('stays off when the check fails', async () => {
    vi.mocked(invoke).mockRejectedValue(new Error('lost'));
    const hook = render(true);
    await act(async () => {});
    expect(hook.result.current).toBe(false);
  });
});
