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
  cachedCsrfToken =
    res.headers["set-cookie"]
      ?.find((cookie) => cookie.startsWith("csrfToken="))
      ?.split(";")[0]
      .split("=")[1] ?? res.body.csrfToken;
  return cachedCsrfToken;
}

// Unsafe requests echo the CSRF cookie in the header. The token is fetched on
// first await (not at call time) so callers can still chain .set/.send first.
function withCsrf(test) {
  let cookieValue;
  let pending;
  const wrap = {
    set(key, value) {
      if (typeof key === "string" && key.toLowerCase() === "cookie")
        cookieValue = value;
      else if (key && typeof key === "object" && "Cookie" in key) {
        cookieValue = key.Cookie;
        const { Cookie, ...rest } = key;
        if (Object.keys(rest).length) test.set(rest);
      } else test.set(key, value);
      return wrap;
    },
    send(...args) {
      test.send(...args);
      return wrap;
    },
    query(...args) {
      test.query(...args);
      return wrap;
    },
    then(onFulfilled, onRejected) {
      pending ??= (async () => {
        const token = await csrfToken();
        test.set(
          "Cookie",
          cookieValue && !cookieValue.includes("csrfToken=")
            ? `${cookieValue}; csrfToken=${token}`
            : `csrfToken=${token}`
        );
        test.set("x-csrf-token", token);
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
  return wrap;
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
