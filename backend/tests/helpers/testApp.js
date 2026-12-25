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

let cachedCsrfToken;
// One token fetched from the real issuance route, then echoed like the SPA does.
async function csrfToken() {
  if (cachedCsrfToken) return cachedCsrfToken;
  const res = await agent.get("/api/csrf-token").set("Origin", PAGE_ORIGIN);
  const token =
    res.headers["set-cookie"]
      ?.find((cookie) => cookie.startsWith("csrfToken="))
      ?.split(";")[0]
      .split("=")[1] ?? res.body?.csrfToken;
  // Only a real token is cached: a refused fetch (429) must not poison it.
  if (token) cachedCsrfToken = token;
  return token;
}

// Unsafe requests echo the CSRF cookie in the header. The token is fetched on
// first await (not at call time) so callers can still chain .set/.send first.
function withCsrf(test) {
  let cookieValue;
  let pending;
  let proxy;
  const wrap = {
    set(key, value) {
      if (typeof key === "string" && key.toLowerCase() === "cookie")
        cookieValue = value;
      else if (key && typeof key === "object" && "Cookie" in key) {
        cookieValue = key.Cookie;
        const rest = { ...key };
        delete rest.Cookie;
        if (Object.keys(rest).length) test.set(rest);
      } else test.set(key, value);
      return proxy;
    },
    send(...args) {
      test.send(...args);
      return proxy;
    },
    query(...args) {
      test.query(...args);
      return proxy;
    },
    then(onFulfilled, onRejected) {
      pending ??= (async () => {
        const token = await csrfToken();
        if (token) {
          test.set(
            "Cookie",
            cookieValue && !cookieValue.includes("csrfToken=")
              ? `${cookieValue}; csrfToken=${token}`
              : `csrfToken=${token}`
          );
          test.set("x-csrf-token", token);
        } else if (cookieValue) {
          // No token (e.g. the token route was rate-limited): send the caller's cookies as-is.
          test.set("Cookie", cookieValue);
        }
        return test;
      })();
      return pending.then(onFulfilled, onRejected);
    },
    catch(onRejected) {
      return wrap.then(undefined, onRejected);
    },
    finally(onFinally) {
      return wrap.then().finally(onFinally);
    }
  };
  // Any other chainable call (.timeout, .expect, ...) forwards and stays wrapped.
  proxy = new Proxy(wrap, {
    get(target, prop) {
      if (prop in target) return target[prop];
      const value = test[prop];
      return typeof value === "function"
        ? (...args) => {
            value.apply(test, args);
            return proxy;
          }
        : value;
    }
  });
  return proxy;
}

/** Every request carries the current build id and the page's origin, like a browser's. */
export const request = Object.fromEntries(
  ["get", "post", "put", "patch", "delete", "options", "head"].map((method) => [
    method,
    (...args) => {
      const test = agent[method](...args)
        .set(CLIENT_VERSION_HEADER, CURRENT_CLIENT)
        .set("Origin", PAGE_ORIGIN);
      return ["post", "put", "patch", "delete"].includes(method)
        ? withCsrf(test)
        : test;
    }
  ])
);
