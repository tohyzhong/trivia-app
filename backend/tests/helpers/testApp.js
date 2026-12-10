import "./testEnv.js";
import supertest from "supertest";
import app from "../../server.js";
import {
  CLIENT_VERSION_HEADER,
  MIN_CLIENT_PROTOCOL
} from "../../utils/clientVersion.js";

/** The build id a current browser sends; a request that tests an outdated one overrides it. */
export const CURRENT_CLIENT = String(MIN_CLIENT_PROTOCOL);

const agent = supertest(app);

/** The page the API serves, as a browser names it in `Origin`. */
export const PAGE_ORIGIN = process.env.FRONTEND_URL;

/** Every request carries the current build id and the page's origin, like a browser's. */
export const request = Object.fromEntries(
  ["get", "post", "put", "patch", "delete", "options", "head"].map((method) => [
    method,
    (...args) =>
      agent[method](...args)
        .set(CLIENT_VERSION_HEADER, CURRENT_CLIENT)
        .set("Origin", PAGE_ORIGIN)
  ])
);
