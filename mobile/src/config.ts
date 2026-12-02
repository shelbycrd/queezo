/** Normalises the API base URL once. Everything goes through this single HTTPS origin. */
export function parseApiUrl(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value) throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and set it.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL is not a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('EXPO_PUBLIC_API_URL must be http(s).');
  if (url.protocol === 'http:' && !__DEV__) throw new Error('EXPO_PUBLIC_API_URL must use HTTPS in release builds.');
  if (url.search || url.hash || url.username || url.password) {
    throw new Error('EXPO_PUBLIC_API_URL must not contain credentials, a query or a fragment.');
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

export function getApiUrl(): string {
  return parseApiUrl(process.env.EXPO_PUBLIC_API_URL);
}
