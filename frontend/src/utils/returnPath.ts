/** The sign-in page address that sends the visitor on to `path` once they are signed in. */
export const loginUrlFor = (path: string) =>
  `/auth/login?error=login_required&next=${encodeURIComponent(path)}`;

/** `page`, carrying where to return to once signed in; `next` is vetted, never passed on raw. */
export const withReturnPath = (page: string, next: string | null) => {
  const path = safeReturnPath(next);
  return path === "/" ? page : `${page}?next=${encodeURIComponent(path)}`;
};

/**
 * Where to go after sign-in. `next` comes from the address bar, so only a path on this site is
 * followed: not another site and not a sign-in page again. The browser's own URL parser decides
 * what a value means (it drops tabs and newlines, reads `\` as `/`, and folds `.` segments), so a
 * regex on the raw text cannot be trusted; the answer is the parsed path, never the raw text.
 */
export const safeReturnPath = (next: string | null) => {
  if (!next?.startsWith("/")) return "/";
  let url: URL;
  try {
    url = new URL(next, window.location.origin);
  } catch {
    return "/"; // a value the browser cannot parse ("//", "//[") is no address to return to
  }
  const path = url.pathname + url.search + url.hash;
  const sameSite = url.origin === window.location.origin;
  // A path that starts with "//" would be read as another site's address by the history API.
  const signIn = /^\/auth(?:\/|$)/i.test(url.pathname);
  return sameSite && !signIn && !path.startsWith("//") ? path : "/";
};
