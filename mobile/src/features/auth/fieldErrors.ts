import { isApiError } from '../../api/errors';

/** Pulls per-field messages out of the backend's validation envelope when it has them. */
export function fieldErrorsFrom(error: unknown): Record<string, string> {
  if (!isApiError(error) || !Array.isArray(error.details)) return {};
  const result: Record<string, string> = {};
  for (const item of error.details as Array<{ loc?: unknown[]; field?: string; msg?: string; message?: string }>) {
    const field = item.field ?? (Array.isArray(item.loc) ? String(item.loc[item.loc.length - 1]) : undefined);
    const message = item.msg ?? item.message;
    if (field && message && !(field in result)) result[field] = message;
  }
  return result;
}
