import { invoke } from '@forge/bridge';
import type { ApiResult, ErrorCode } from '../shared/types/api';

export class ClientError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export async function call<T>(name: string, payload: Record<string, unknown> = {}): Promise<T> {
  let result: ApiResult<T>;
  try {
    const response = await invoke<ApiResult<T>>(name, payload);
    // Bridge 7 types also allow the documented metadata envelope.
    result = 'body' in response ? response.body : response;
  } catch {
    throw new ClientError(
      'UPSTREAM_ERROR',
      'ContextGuard could not connect to Jira. Reload the app and check your access.',
    );
  }
  if (!result.ok) throw new ClientError(result.error.code, result.error.message);
  return result.data;
}

export const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : 'Something went wrong. Try again.';
