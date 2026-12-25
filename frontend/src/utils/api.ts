import { messageOf } from "./messageOf";

const configuredUrl = import.meta.env.VITE_API_URL;
// A build without the address would send every call to `undefined/api/...`, or to the page's own host.
if (!configuredUrl) {
  throw new Error(
    "VITE_API_URL is not set: set it to the address of the API server before building or starting the app."
  );
}

/** The address of the API server: every call and the live connection start from it. */
export const API_URL: string = configuredUrl;

/** A call that failed: the server answered a failure status, or (status 0) no answer came. `message` reads well to a player. */
export class ApiError extends Error {
  status: number;
  /** The parsed reply of a failure that had one. */
  body?: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

/** The message of a failure that came with none. */
export const NO_MESSAGE = "Request failed";

interface ApiOptions {
  method?: string;
  body?: unknown;
  /** Wording for a failure the server gave no message for. */
  fallback?: string;
  /** Lets the caller cancel the call; the time limit still applies. */
  signal?: AbortSignal;
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** The CSRF token the server issued in a readable cookie, or undefined. */
export const csrfTokenFromCookie = (): string | undefined =>
  document.cookie
    .split("; ")
    .find((entry) => entry.startsWith("csrfToken="))
    ?.slice("csrfToken=".length);

/** Fetches a fresh CSRF token when none is stored yet; returns it or undefined. */
export async function ensureCsrfToken(): Promise<string | undefined> {
  const stored = csrfTokenFromCookie();
  if (stored) return stored;
  try {
    const res = await fetch(`${API_URL}/api/csrf-token`, {
      credentials: "include"
    });
    if (!res.ok) return undefined;
    const body = (await res.json().catch(() => undefined)) as
      { csrfToken?: string } | undefined;
    return body?.csrfToken ?? csrfTokenFromCookie();
  } catch {
    return undefined;
  }
}

const REQUEST_TIMEOUT_MS = 15000;
const MAX_FAILURE_TEXT = 200;

/** One signal that aborts when the time limit passes or the caller's signal aborts. */
const limitedBy = (callerSignal?: AbortSignal) => {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  if (!callerSignal) return timeout;

  const combined = new AbortController();
  for (const source of [timeout, callerSignal]) {
    if (source.aborted) combined.abort(source.reason);
    else {
      source.addEventListener("abort", () => combined.abort(source.reason), {
        once: true
      });
    }
  }
  return combined.signal;
};

const noAnswer = (error: unknown) =>
  new ApiError(
    0,
    (error as Error)?.name === "TimeoutError"
      ? "The server took too long to respond. Try again."
      : "Could not reach the server. Check your connection and try again."
  );

/** The reply body as text; a short plain-text failure (a gateway's "Bad Gateway") can be shown as it is. */
const bodyText = async (copy: Response | undefined) => {
  try {
    return ((await copy?.text()) ?? "").trim();
  } catch {
    return "";
  }
};

/** A picture goes as its own bytes and type; everything else as JSON. */
const payloadOf = (body: unknown) =>
  body instanceof Blob
    ? { headers: { "Content-Type": body.type }, body }
    : {
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body)
      };

/** Reads the reply once; a failure status or an unreadable success throws an ApiError. */
const readReply = async <T>(res: Response, fallback: string): Promise<T> => {
  // The body can be read once; keep a copy to describe a reply that is not JSON.
  const copy = res.clone?.();
  const data = await res.json().catch(() => undefined);

  if (data !== undefined) {
    if (res.ok) return data as T;
    throw new ApiError(
      res.status,
      messageOf(data && typeof data === "object" ? data : {}, fallback),
      data
    );
  }

  const text = await bodyText(copy);
  if (res.ok) {
    if (text === "") return null as T;
    throw new ApiError(res.status, fallback);
  }
  throw new ApiError(
    res.status,
    text !== "" && text.length <= MAX_FAILURE_TEXT ? text : fallback
  );
};

/**
 * Calls the API with the session cookie and returns the parsed body (null for an empty success).
 * A failure throws an ApiError.
 */
/** Writes echo the CSRF cookie in a header; a missing token fails before any call.
 * Synchronous when the cookie is already there, so the call still starts at once. */
const csrfHeaders = (
  method: string
): Record<string, string> | Promise<Record<string, string>> => {
  if (!UNSAFE_METHODS.has(method.toUpperCase())) return {};
  const stored = csrfTokenFromCookie();
  if (stored) return { "x-csrf-token": stored };
  return ensureCsrfToken().then((csrf) => {
    if (!csrf) throw new ApiError(0, "Could not reach the server. Try again.");
    return { "x-csrf-token": csrf };
  });
};

const requestInit = (
  method: string,
  body: unknown,
  signal: AbortSignal | undefined
): RequestInit | Promise<RequestInit> => {
  const payload = body !== undefined ? payloadOf(body) : undefined;
  const build = (csrf: Record<string, string>): RequestInit => {
    const headers = { ...(payload?.headers ?? {}), ...csrf };
    return {
      method,
      credentials: "include",
      // A hung request must not keep a busy guard locked for ever.
      signal: limitedBy(signal),
      ...(payload ?? {}),
      ...(Object.keys(headers).length > 0 && { headers })
    };
  };
  const extra = csrfHeaders(method);
  return extra instanceof Promise ? extra.then(build) : build(extra);
};

export const api = async <T = unknown>(
  path: string,
  { method = "GET", body, fallback = NO_MESSAGE, signal }: ApiOptions = {}
): Promise<T> => {
  let res: Response;
  try {
    const init = requestInit(method, body, signal);
    res = await fetch(
      `${API_URL}${path}`,
      init instanceof Promise ? await init : init
    );
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw noAnswer(error);
  }

  return readReply<T>(res, fallback);
};

/** The words for a failed call: what the server said, else `fallback` (a failure that is not the API's). */
export const failureOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;
