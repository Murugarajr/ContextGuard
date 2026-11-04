import type { ApiResult, ErrorCode } from '../../shared/types/api';

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export async function safely<T>(operation: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await operation() };
  } catch (error) {
    if (error instanceof AppError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    // Do not log payloads, Jira responses, tokens, or user content.
    console.error(JSON.stringify({ event: 'resolver_failed', code: 'UPSTREAM_ERROR' }));
    return {
      ok: false,
      error: { code: 'UPSTREAM_ERROR', message: 'Jira could not be reached. Try again.' },
    };
  }
}
