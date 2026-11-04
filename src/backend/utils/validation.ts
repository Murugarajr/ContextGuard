import { AppError } from './errors';
import type { ReleaseSelection } from '../../shared/types/release';

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new AppError('INVALID_INPUT', 'The request must be an object.');
  }
  return value as Record<string, unknown>;
}

export function numericId(value: unknown): string {
  if (typeof value !== 'string' || !/^[1-9]\d{0,19}$/.test(value)) {
    throw new AppError('INVALID_INPUT', 'Choose a valid Jira release.');
  }
  return value;
}

export function cursor(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0 || value.length > 4096) {
    throw new AppError('INVALID_INPUT', 'The page cursor is invalid. Refresh the release.');
  }
  return value;
}

export function offset(value: unknown): number {
  if (value === undefined) return 0;
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    throw new AppError('INVALID_INPUT', 'The page offset is invalid.');
  }
  return value as number;
}

export function selection(value: unknown): ReleaseSelection {
  const input = record(value);
  if (input.kind !== 'version' && input.kind !== 'epic') {
    throw new AppError('INVALID_INPUT', 'Select a fix version or a release epic.');
  }
  return { kind: input.kind, id: numericId(input.id) };
}
