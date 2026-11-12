import type { SnapshotStorageFailure } from '../../shared/types/snapshot';

/** Age is always shown: a snapshot is historical by definition, whatever its age. */
export function snapshotAge(savedAt: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(savedAt)) / 60_000);
  const unit = (value: number, name: string) => `${value} ${name}${value === 1 ? '' : 's'} ago`;
  if (minutes < 1) return 'just now';
  if (minutes < 60) return unit(minutes, 'minute');
  if (minutes < 24 * 60) return unit(Math.floor(minutes / 60), 'hour');
  return unit(Math.floor(minutes / (24 * 60)), 'day');
}

export const time = (value: string) => (
  <time dateTime={value}>{new Date(value).toLocaleString()}</time>
);

export const storageMessage = (
  state: SnapshotStorageFailure,
  action: string,
  verb: 'read' | 'written',
) =>
  state === 'rate-limited'
    ? `${action}: the storage rate limit was reached. Try again later.`
    : `${action}: storage could not be ${verb}. Try again later.`;

export const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);
