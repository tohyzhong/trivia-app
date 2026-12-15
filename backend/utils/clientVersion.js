/**
 * The round protocol a browser build speaks, as one whole number it sends in the `X-Client-Version`
 * header and in the socket handshake. Protocol 1 drove the round from the client (reveal and advance
 * calls); protocol 2 leaves the clock to the server (Lock in and Ready). The server turns a build
 * away when its number is below `MIN_CLIENT_PROTOCOL`, or when it sends none: a build that predates
 * the header predates the protocol. Raise the minimum, and the number in
 * `frontend/src/utils/clientVersion.ts`, together whenever a change would break the previous build.
 */
export const MIN_CLIENT_PROTOCOL = 2;

export const CLIENT_VERSION_HEADER = "x-client-version";

/** The text an outdated build shows its player, over HTTP and in the socket handshake alike. */
export const OUTDATED_MESSAGE = "A new version is available, please reload";

/** Whether `value`, as a client sent it, names a protocol the server still speaks. */
export const isCurrentClient = (value) =>
  /^\d+$/.test(String(value)) && Number(value) >= MIN_CLIENT_PROTOCOL;

/** Express middleware: answers 426 to a request from an outdated or unversioned build. */
export function requireCurrentClient(req, res, next) {
  if (isCurrentClient(req.get(CLIENT_VERSION_HEADER))) return next();
  return res.status(426).json({ message: OUTDATED_MESSAGE });
}
