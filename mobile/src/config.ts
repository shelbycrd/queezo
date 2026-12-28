import { parseApiOrigin } from '../api-origin.cjs';

export function parseApiUrl(raw: string | undefined): string {
  return parseApiOrigin(raw, __DEV__);
}

export function getApiUrl(): string {
  return parseApiUrl(process.env.EXPO_PUBLIC_API_URL);
}
