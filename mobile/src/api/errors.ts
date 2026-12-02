/** `auth`: the server rejected the session. `network`/`timeout`: no usable answer, the session is untouched. */
export type ApiErrorKind = 'auth' | 'network' | 'timeout' | 'rate_limit' | 'server' | 'client' | 'stale';

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number;
  readonly details: unknown;
  readonly retryAfterSeconds: number | null;

  constructor(
    kind: ApiErrorKind,
    message: string,
    status = 0,
    details: unknown = undefined,
    retryAfterSeconds: number | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }

  /** Worth retrying automatically for idempotent reads. */
  get transient(): boolean {
    return this.kind === 'network' || this.kind === 'timeout' || this.kind === 'server';
  }
}

export const isApiError = (value: unknown): value is ApiError => value instanceof ApiError;

export function describeError(error: unknown): string {
  if (!isApiError(error)) return 'Something went wrong. Please try again.';
  switch (error.kind) {
    case 'network':
      return "Can't reach Queezo. Check your connection and try again.";
    case 'timeout':
      return 'Queezo took too long to respond. Try again.';
    case 'rate_limit':
      return error.retryAfterSeconds
        ? `Too many attempts. Try again in ${Math.ceil(error.retryAfterSeconds / 60)} min.`
        : 'Too many attempts. Please wait and try again.';
    case 'server':
      return 'Queezo had a problem. Try again shortly.';
    default:
      return error.message;
  }
}
