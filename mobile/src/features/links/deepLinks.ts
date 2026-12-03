/**
 * Accepted app links. Same paths as the website, so a production domain's Universal Links / App Links and
 * the `queezo://` scheme resolve identically:
 *   /shared/<token>   shared or public deck      /u/<username> or /user/<username>   profile
 *   /room/<uuid>, /rooms/<uuid>   study room (membership is checked by the server when it opens)
 *   /deck/<id>, /pomodoro, /deadlines, /schedule, /gwa, /flashcards, /social   in-app destinations
 * Anything else is rejected, so a crafted link cannot reach arbitrary screens or carry extra parameters.
 */
const PATTERNS: [RegExp, (match: RegExpExecArray) => string][] = [
  [/^\/shared\/([A-Za-z0-9_-]{32,64})$/, (m) => `/shared/${m[1]}`],
  [/^\/(?:u|user)\/([A-Za-z0-9_]{3,32})$/, (m) => `/user/${m[1].toLowerCase()}`],
  [/^\/rooms?\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})$/, (m) => `/room/${m[1].toLowerCase()}`],
  [/^\/deck\/(\d{1,12})$/, (m) => `/deck/${m[1]}`],
  [/^\/(pomodoro|deadlines|schedule|gwa|flashcards|social|search)$/, (m) => `/${m[1]}`],
];

/** Map a URL (any scheme or host) or a bare path to an in-app route, or null when unsupported. */
export function linkRoute(url: string | null | undefined): string | null {
  if (!url) return null;
  let path = url.trim();
  const scheme = /^queezo:\/\/(.*)$/i.exec(path);
  if (scheme) path = '/' + scheme[1];
  else if (/^https?:\/\//i.test(path)) {
    try { path = new URL(path).pathname; } catch { return null; }
  }
  path = path.replace(/[?#].*$/, '').replace(/\/+$/, '') || '/';
  if (!path.startsWith('/')) path = '/' + path;
  for (const [pattern, build] of PATTERNS) {
    const match = pattern.exec(path);
    if (match) return build(match);
  }
  return null;
}
