export type ErrorCode =
  'INVALID_INPUT' | 'PERMISSION_DENIED' | 'NOT_FOUND' | 'RATE_LIMITED' | 'UPSTREAM_ERROR';

export type ApiResult<T> =
  { ok: true; data: T } | { ok: false; error: { code: ErrorCode; message: string } };
