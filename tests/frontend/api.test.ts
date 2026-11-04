import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@forge/bridge';
import { call } from '../../src/frontend/api';

vi.mock('@forge/bridge', () => ({ invoke: vi.fn() }));
beforeEach(() => vi.clearAllMocks());

describe('Forge bridge result handling', () => {
  it('accepts direct resolver results', async () => {
    vi.mocked(invoke).mockResolvedValue({ ok: true, data: { releases: [] } });
    await expect(call('listReleases')).resolves.toEqual({ releases: [] });
  });

  it('unwraps the SDK metadata envelope', async () => {
    vi.mocked(invoke).mockResolvedValue({
      body: { ok: true, data: { releases: [] } },
      metadata: {},
    });
    await expect(call('listReleases')).resolves.toEqual({ releases: [] });
  });

  it('preserves typed permission errors inside an envelope', async () => {
    vi.mocked(invoke).mockResolvedValue({
      body: { ok: false, error: { code: 'PERMISSION_DENIED', message: 'Access needed.' } },
    });
    await expect(call('listReleases')).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      message: 'Access needed.',
    });
  });
});
