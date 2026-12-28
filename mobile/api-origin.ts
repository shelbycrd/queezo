export function parseApiOrigin(raw: string | undefined, allowHttp: boolean): string {
  const value = (raw ?? '').trim();
  if (!value) throw new Error('EXPO_PUBLIC_API_URL is not set. Copy .env.example to .env and set it.');
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL is not a valid URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('EXPO_PUBLIC_API_URL must be http(s).');
  if (url.protocol === 'http:' && !allowHttp) throw new Error('EXPO_PUBLIC_API_URL must use HTTPS in release builds.');
  if (url.search || url.hash || url.username || url.password) {
    throw new Error('EXPO_PUBLIC_API_URL must not contain credentials, a query or a fragment.');
  }
  if (url.pathname !== '/') throw new Error('EXPO_PUBLIC_API_URL must be an origin without a path.');
  return url.origin;
}
