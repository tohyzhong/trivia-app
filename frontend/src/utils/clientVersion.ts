/**
 * The round protocol this build speaks, sent to the server with every API call and in the socket
 * handshake. The server answers 426 to a build below the protocol it needs, and the page then asks
 * the player to reload. Keep it equal to `MIN_CLIENT_PROTOCOL` in `backend/utils/clientVersion.js`
 * when a change makes the previous build unusable.
 */
export const CLIENT_PROTOCOL = 2;

/** What the server says to an outdated build, over HTTP and in a refused socket handshake. */
export const OUTDATED_MESSAGE = "A new version is available, please reload";

/** Dispatched on `window` when the server answers 426 to an API call. */
export const OUTDATED_EVENT = "client-outdated";

// Only the game routes check the build; any other call keeps a request that needs no preflight.
const API_PREFIX = `${import.meta.env.VITE_API_URL}/api/lobby/`;

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

/**
 * Wraps `window.fetch` once so every call to this app's game routes carries `X-Client-Version`, and
 * a 426 answer raises `OUTDATED_EVENT`. Other calls are left alone: the extra header would make
 * another origin refuse the preflight, and costs this API a preflight it does not need.
 */
export function sendClientVersion(): void {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (!urlOf(input).startsWith(API_PREFIX)) return nativeFetch(input, init);
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    );
    headers.set("X-Client-Version", String(CLIENT_PROTOCOL));
    const res = await nativeFetch(input, { ...init, headers });
    if (res.status === 426) window.dispatchEvent(new Event(OUTDATED_EVENT));
    return res;
  };
}
