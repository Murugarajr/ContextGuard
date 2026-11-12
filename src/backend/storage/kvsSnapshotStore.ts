import { kvs, MetadataField, WhereConditions } from '@forge/kvs';
import { SnapshotStorageError, type SnapshotStore } from './snapshotStore';

/** HTTP 429 is treated as a rate limit; every other failure is reported as unavailable. The KVS
 * error code for a FAIL_IF_EXISTS conflict is not documented, so conflicts are not retried. */
function storageError(error: unknown): SnapshotStorageError {
  const status =
    error !== null && typeof error === 'object' && 'responseDetails' in error
      ? (error as { responseDetails?: { status?: unknown } }).responseDetails?.status
      : undefined;
  return new SnapshotStorageError(status === 429 ? 'rate-limited' : 'unavailable');
}

async function guarded<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw storageError(error);
  }
}

export const kvsSnapshotStore: SnapshotStore = {
  create: (key, value, ttlDays) =>
    guarded(() =>
      kvs.set(key, value, { ttl: { value: ttlDays, unit: 'DAYS' }, keyPolicy: 'FAIL_IF_EXISTS' }),
    ),
  read: (key) =>
    guarded(async () => {
      const result = await kvs.get<unknown>(key, { metadataFields: [MetadataField.EXPIRE_TIME] });
      return result && { key: result.key, value: result.value, expireTime: result.expireTime };
    }),
  list: (prefix, limit) =>
    guarded(async () => {
      const page = await kvs
        .query({ metadataFields: [MetadataField.EXPIRE_TIME] })
        .where('key', WhereConditions.beginsWith(prefix))
        .limit(limit)
        .getMany<unknown>();
      return {
        entries: page.results.map((item) => ({
          key: item.key,
          value: item.value,
          expireTime: item.expireTime,
        })),
        more: page.nextCursor !== undefined,
      };
    }),
  remove: (key) => guarded(() => kvs.delete(key)),
};
