import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import User from "../models/User.js";
import app from "../server.js";
import { mailer } from "../utils/mail.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

// The two routes that answer before they mail, with the body that names the account.
const ROUTES = [
  ["forgotpassword", ({ email }) => ({ email })],
  ["send-verification-email", ({ username }) => ({ username })]
];

const post = (route, body) =>
  request.post(`/api/auth/${route}`).timeout(5000).send(body);
// Express hands a late error to its own logger on a later turn of the event loop.
const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

let errorLog;
const testEnv = app.get("env");

beforeEach(() => {
  errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  app.set("env", testEnv);
  vi.restoreAllMocks();
});

describe.each(ROUTES)("%s", (route, bodyFor) => {
  it("answers a server error when the account cannot be looked up", async () => {
    const user = await createUser({ verified: false });
    vi.spyOn(User, "findOne").mockImplementationOnce(() => {
      throw new Error("db down");
    });

    const res = await post(route, bodyFor(user));

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error" });
    expect(mail.sent).toHaveLength(0);
  });

  it("logs a failure after its answer once, without trying to answer again", async () => {
    const user = await createUser({ verified: false });
    const failure = new Error("mailer broke");
    vi.spyOn(mailer, "sendMail").mockRejectedValueOnce(failure);
    // As in production, where Express also logs any error a route hands on to it.
    app.set("env", "production");

    const res = await post(route, bodyFor(user));
    // The mail fails after the answer, which a busy host can reach late.
    await vi.waitFor(() => expect(errorLog).toHaveBeenCalled(), {
      timeout: 4000
    });
    await nextTurn();
    await nextTurn();

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: expect.stringMatching(/\S/) });
    expect(errorLog.mock.calls).toEqual([[failure]]);
  });
});

describe("forgotpassword for an address no account uses", () => {
  it("answers as usual, mails nothing and raises no error", async () => {
    const res = await post("forgotpassword", {
      email: "nobody@example.test"
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: expect.stringMatching(/\S/) });
    expect(mail.sent).toHaveLength(0);
    expect(errorLog).not.toHaveBeenCalled();
  });
});
