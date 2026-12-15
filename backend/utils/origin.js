import "dotenv/config";

// The browser origins that may call the API and open a socket. The frontend's own origin comes from
// FRONTEND_URL (http://localhost:5173 in development and e2e), reduced to its origin so a trailing
// slash still matches; the cron service calls the API too. A URL without a scheme has the origin
// "null", which sandboxed pages also send, so it is never allowed.
export const ALLOWED_ORIGINS = new Set(
  [
    process.env.FRONTEND_URL && new URL(process.env.FRONTEND_URL).origin,
    "https://console.cron-job.org"
  ].filter((origin) => origin && origin !== "null")
);
