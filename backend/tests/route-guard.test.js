import { beforeEach, describe, expect, it } from "vitest";
import app, { apiRouters } from "../server.js";
import { request } from "./helpers/testApp.js";
import { guestSession } from "./helpers/users.js";

// The anonymous endpoints: who the caller is, starting as a guest, sign-in, the second-factor steps (each checks its own step token),
// account recovery and verification links, the contact form, the Stripe webhook, stored pictures.
const PUBLIC = [
  "GET /api/auth/me",
  "POST /api/auth/guest",
  "POST /api/auth/register",
  "POST /api/auth/login",
  "POST /api/auth/logout",
  "POST /api/auth/forgotpassword",
  "POST /api/auth/verifyreset",
  "POST /api/auth/resetpassword",
  "POST /api/auth/send-verification-email",
  "POST /api/auth/verify",
  "POST /api/mfa/verify",
  "POST /api/mfa/enrol/link",
  "POST /api/mfa/enrol",
  "POST /api/mfa/enrol/confirm",
  "POST /api/settings/contact",
  "POST /api/settings/verify-action",
  "POST /api/shop/webhook",
  "GET /api/pictures/x"
];

// What a guest session reaches besides them: the calls of a solo game and of the daily puzzle.
const GUEST = [
  "GET /api/lobby/check",
  "POST /api/lobby/create",
  "POST /api/lobby/connect/x",
  "POST /api/lobby/updateSettings/x",
  "POST /api/lobby/startlobby/x",
  "POST /api/lobby/submit/x",
  "POST /api/lobby/lock/x",
  "POST /api/lobby/ready/x",
  "POST /api/lobby/intermission-ready/x",
  "POST /api/lobby/leave/x",
  "POST /api/knowledgelobby/create",
  "POST /api/knowledgelobby/updateSettings/x",
  "GET /api/knowledgelobby/search",
  "GET /api/daily/archive",
  "GET /api/daily/today",
  "GET /api/daily/x",
  "GET /api/daily/x/stage/x",
  "POST /api/daily/x/guess"
];

/** Every `METHOD /api/<mount><route>` the routers register, read from Express's router stacks. */
function registeredRoutes() {
  return Object.entries(apiRouters).flatMap(([mount, router]) =>
    router.stack
      .filter((layer) => layer.route)
      .flatMap(({ route }) =>
        Object.keys(route.methods).map(
          (method) =>
            `${method.toUpperCase()} /api${mount}${route.path.replace(/:\w+/g, "x")}`
        )
      )
  );
}

describe("deny by default", () => {
  const routes = registeredRoutes();

  it("lists the anonymous endpoints exactly", () => {
    expect(PUBLIC.filter((route) => !routes.includes(route))).toEqual([]);
    expect(PUBLIC).toHaveLength(18);
  });

  it("reads a route table large enough to mean something", () => {
    expect(routes.length).toBeGreaterThan(60);
  });

  it.each(routes.filter((route) => !PUBLIC.includes(route)))(
    "%s answers 401 without a session",
    async (route) => {
      const [method, path] = route.split(" ");
      const res = await request[method.toLowerCase()](path);
      expect(res.status).toBe(401);
    }
  );

  it.each(PUBLIC)("%s stays reachable without a session", async (route) => {
    const [method, path] = route.split(" ");
    const res = await request[method.toLowerCase()](path).send({});
    expect(res.status).not.toBe(401);
  });

  it("reaches the anonymous endpoints with a trailing slash too", async () => {
    // Stripe may post to the address as configured, slash included.
    const res = await request.post("/api/shop/webhook/").send({});
    expect(res.status).not.toBe(401);
  });

  it("puts only the known middleware and the public router before the guard", () => {
    const names = app.router.stack.map((layer) => layer.name);
    expect(names.slice(0, names.indexOf("authenticate"))).toEqual([
      "requestId",
      "helmetMiddleware",
      "noStore",
      "corsMiddleware",
      "securityEvents",
      "requireAllowedOrigin",
      "rawParser",
      "rateLimit",
      "jsonParser",
      "defaultBody",
      "cookieParser",
      "requireCsrf",
      "handle",
      "mailRefusalScope",
      "logger",
      "router",
      "requireCurrentClient",
      "router",
      "router"
    ]);
  });
});

describe("what a guest session reaches", () => {
  const routes = registeredRoutes();
  let cookie;
  beforeEach(async () => {
    ({ cookie } = await guestSession(request));
  });

  const send = (route) => {
    const [method, path] = route.split(" ");
    return request[method.toLowerCase()](path).set("Cookie", cookie);
  };

  it("names routes that exist", () => {
    expect(GUEST.filter((route) => !routes.includes(route))).toEqual([]);
  });

  it.each(GUEST)("%s lets a guest in", async (route) => {
    const res = await send(route);
    expect(res.status).not.toBe(401);
  });

  it.each(
    routes.filter((route) => !PUBLIC.includes(route) && !GUEST.includes(route))
  )("%s answers 401 to a guest", async (route) => {
    const res = await send(route);
    expect(res.status).toBe(401);
  });
});
