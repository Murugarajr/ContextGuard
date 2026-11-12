/** Storage boundary for release snapshots; the Forge KVS adapter lives in kvsSnapshotStore.ts. */
export type StoredEntry = { key: string; value: unknown; expireTime?: string };

export interface SnapshotStore {
  /** Creates a new entry with a TTL; never overwrites an existing key. */
  create(key: string, value: unknown, ttlDays: number): Promise<void>;
  read(key: string): Promise<StoredEntry | undefined>;
  /** One prefix listing of at most `limit` entries; `more` reports whether storage holds more. */
  list(prefix: string, limit: number): Promise<{ entries: StoredEntry[]; more: boolean }>;
  remove(key: string): Promise<void>;
}

export type StorageFailureReason = 'rate-limited' | 'unavailable';

/** Every failure from the storage service is converted to this; no storage detail is kept. */
export class SnapshotStorageError extends Error {
  constructor(public readonly reason: StorageFailureReason) {
    super(`Snapshot storage ${reason}`);
  }
}
