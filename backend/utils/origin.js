import "dotenv/config";
import { isPictureUpload, isWebhook } from "./limits.js";

// The browser origins that may call the API and open a socket. The frontend's own origin comes from
// FRONTEND_URL (http://localhost:5173 in development and e2e), reduced to its origin so a trailing
// slash still matches. A URL without a scheme has the origin "null", which sandboxed pages also
// send, so it is never allowed.
export const ALLOWED_ORIGINS = new Set(
  [process.env.FRONTEND_URL && new URL(process.env.FRONTEND_URL).origin].filter(
    (origin) => origin && origin !== "null"
  )
);

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Express middleware, mounted on `/api` before the body parsers. The session cookie rides along on
 * a request from any site, so a write is served only when the browser names one of ALLOWED_ORIGINS
 * (403), and only when its body, if any, is JSON (415): a form a foreign page can post without a
 * preflight never reaches a route. A picture upload may send an image instead, which a form cannot.
 * Reads pass, and so does the webhook: Stripe signs it, sends no Origin, and its raw body is read
 * before express.json(). `Sec-Fetch-Site` is not used: the
 * page and the API are on different sites, so every legitimate call is cross-site.
 */
export function requireAllowedOrigin(req, res, next) {
  if (!UNSAFE_METHODS.has(req.method) || isWebhook(req)) return next();
  if (!ALLOWED_ORIGINS.has(req.get("Origin")))
    return res
      .status(403)
      .json({ message: "This request is not allowed from this site." });
  // An upload is the one write whose body is an image; the route checks which image.
  if (isPictureUpload(req) && req.is("image/*")) return next();
  // A body without a type is refused too; an empty POST with no type is just a call with no data.
  const notJson = req.get("Content-Type")
    ? req.is("application/json") === false
    : Number(req.get("Content-Length")) > 0;
  if (notJson)
    return res
      .status(415)
      .json({ message: "Send the request body as application/json." });
  return next();
}
