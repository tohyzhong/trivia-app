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

/** Every request carries the current build id, like the one a browser sends. */
export const request = Object.fromEntries(
  ["get", "post", "put", "patch", "delete", "options", "head"].map((method) => [
    method,
    (...args) =>
      agent[method](...args).set(CLIENT_VERSION_HEADER, CURRENT_CLIENT)
  ])
);
