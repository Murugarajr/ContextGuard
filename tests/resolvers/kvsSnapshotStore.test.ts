import { beforeEach, describe, expect, it, vi } from 'vitest';

const { kvs, beginsWith, chain } = vi.hoisted(() => {
  const chain = {
    where: vi.fn(),
    limit: vi.fn(),
    getMany: vi.fn(),
  };
  chain.where.mockReturnValue(chain);
  chain.limit.mockReturnValue(chain);
  const kvs = {
    set: vi.fn(),
    get: vi.fn(),
    delete: vi.fn(),
    query: vi.fn(() => chain),
  };
  const beginsWith = vi.fn((value: string) => ({ condition: 'BEGINS_WITH', values: [value] }));
  return { kvs, beginsWith, chain };
});

vi.mock('@forge/kvs', () => ({
  kvs,
  MetadataField: { EXPIRE_TIME: 'EXPIRE_TIME' },
  WhereConditions: { beginsWith },
}));

import { kvsSnapshotStore } from '../../src/backend/storage/kvsSnapshotStore';
import { SnapshotStorageError } from '../../src/backend/storage/snapshotStore';

beforeEach(() => {
  kvs.set.mockReset();
  kvs.get.mockReset();
  kvs.delete.mockReset();
  kvs.query.mockClear();
  chain.where.mockClear();
  chain.limit.mockClear();
  chain.getMany.mockReset();
});

describe('Forge KVS snapshot store', () => {
  it('creates with a TTL in days and FAIL_IF_EXISTS, so an existing key is never overwritten', async () => {
    kvs.set.mockResolvedValue(undefined);
    await kvsSnapshotStore.create('snap:v1:k', { a: 1 }, 90);
    expect(kvs.set).toHaveBeenCalledWith(
      'snap:v1:k',
      { a: 1 },
      { ttl: { value: 90, unit: 'DAYS' }, keyPolicy: 'FAIL_IF_EXISTS' },
    );
  });

  it('reads with expiry metadata', async () => {
    kvs.get.mockResolvedValue({ key: 'k', value: { a: 1 }, expireTime: '2027-01-01T00:00:00Z' });
    expect(await kvsSnapshotStore.read('k')).toEqual({
      key: 'k',
      value: { a: 1 },
      expireTime: '2027-01-01T00:00:00Z',
    });
    expect(kvs.get).toHaveBeenCalledWith('k', { metadataFields: ['EXPIRE_TIME'] });
    kvs.get.mockResolvedValue(undefined);
    expect(await kvsSnapshotStore.read('missing')).toBeUndefined();
  });

  it('lists one bounded prefix page with expiry metadata and reports whether more exist', async () => {
    chain.getMany.mockResolvedValue({
      results: [{ key: 'p:1', value: 1, expireTime: 'x' }],
      nextCursor: 'more',
    });
    expect(await kvsSnapshotStore.list('p:', 20)).toEqual({
      entries: [{ key: 'p:1', value: 1, expireTime: 'x' }],
      more: true,
    });
    expect(kvs.query).toHaveBeenCalledWith({ metadataFields: ['EXPIRE_TIME'] });
    expect(chain.where).toHaveBeenCalledWith('key', { condition: 'BEGINS_WITH', values: ['p:'] });
    expect(chain.limit).toHaveBeenCalledWith(20);
    chain.getMany.mockResolvedValue({ results: [] });
    expect(await kvsSnapshotStore.list('p:', 20)).toEqual({ entries: [], more: false });
  });

  it('deletes by key', async () => {
    kvs.delete.mockResolvedValue(undefined);
    await kvsSnapshotStore.remove('k');
    expect(kvs.delete).toHaveBeenCalledWith('k');
  });

  it.each([
    ['HTTP 429', { responseDetails: { status: 429 }, message: 'SENTINELDETAIL' }, 'rate-limited'],
    ['HTTP 500', { responseDetails: { status: 500 }, message: 'SENTINELDETAIL' }, 'unavailable'],
    ['HTTP 409', { responseDetails: { status: 409 }, message: 'SENTINELDETAIL' }, 'unavailable'],
    ['a network error', new TypeError('SENTINELDETAIL fetch failed'), 'unavailable'],
  ])('converts %s into a detail-free %s storage error', async (_name, failure, reason) => {
    kvs.set.mockRejectedValue(failure);
    kvs.get.mockRejectedValue(failure);
    kvs.delete.mockRejectedValue(failure);
    chain.getMany.mockRejectedValue(failure);
    for (const operation of [
      () => kvsSnapshotStore.create('k', 1, 90),
      () => kvsSnapshotStore.read('k'),
      () => kvsSnapshotStore.list('p:', 20),
      () => kvsSnapshotStore.remove('k'),
    ]) {
      const error = await operation().catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(SnapshotStorageError);
      expect(error).toMatchObject({ reason });
      expect(String(error)).not.toContain('SENTINEL');
    }
  });
});
