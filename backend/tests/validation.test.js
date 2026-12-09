import { beforeEach, describe, expect, it, vi } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import User from "../models/User.js";
import { escapeRegex, validate, schemas } from "../utils/validate.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { fixtures } from "./helpers/users.js";

const classicQuestion = (category = "General", n = 1) => ({
  question: `Question ${n}?`,
  options: ["A", "B", "C", "D"],
  correctOption: 1,
  explanation: "Because.",
  category,
  difficulty: 1,
  approved: true
});

const post = (path, cookie, body) =>
  request.post(path).set("Cookie", cookie).send(body);

beforeEach(async () => {
  await ClassicQuestion.create(classicQuestion());
});

describe("signup", () => {
  const register = (body) =>
    request.post("/api/auth/register").send({
      email: "new@example.test",
      username: "newplayer",
      password: "Testpass1",
      ...body
    });

  it.each([
    "constructor",
    "Constructor",
    "prototype",
    "toString",
    "valueOf",
    "hasOwnProperty",
    "system"
  ])("rejects the reserved username %s", async (username) => {
    const res = await register({ username });
    expect(res.status).toBe(400);
    expect(await User.countDocuments({ username })).toBe(0);
  });

  it("answers every broken rule with its message", async () => {
    const res = await register({ username: "ab", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e) => e.msg)).toEqual([
      "Username must be between 5 to 16 characters long",
      "Password must be at least 8 characters long.",
      "Password must contain at least one uppercase letter.",
      "Password must contain at least one number."
    ]);
  });

  it("rejects a password sent as a list", async () => {
    const res = await register({ password: ["Testpass1"] });
    expect(res.status).toBe(400);
  });

  it("rejects a malformed email", async () => {
    const res = await register({ email: "not-an-email" });
    expect(res.body.errors[0].msg).toBe(
      "Please provide a valid email address."
    );
  });

  it("registers a valid user", async () => {
    expect((await register({})).status).toBe(201);
  });
});

describe("settings and contact forms", () => {
  it("rejects a malformed new email and sends nothing", async () => {
    const res = await post(
      "/api/settings/change-email",
      fixtures.basic.cookie,
      {
        username: fixtures.basic.username,
        newEmail: "nope"
      }
    );
    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe("Invalid email format.");
    expect(mail.sent).toHaveLength(0);
  });

  it("rejects a malformed contact email and sends nothing", async () => {
    const res = await request.post("/api/settings/contact").send({
      name: "Pat",
      username: "",
      email: "nope",
      subject: "Hi",
      message: "Hello"
    });
    expect(res.status).toBe(400);
    expect(mail.sent).toHaveLength(0);
  });

  it("rejects a weak reset password", async () => {
    const res = await request
      .post("/api/auth/resetpassword")
      .send({ token: "t", password: "weak" });
    expect(res.status).toBe(400);
    expect(res.body.errors[0].msg).toBe(
      "Password must be at least 8 characters long."
    );
  });
});

describe("validate middleware", () => {
  const run = (req, schemas) => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const next = vi.fn();
    validate(schemas)(req, res, next);
    return { res, next };
  };

  it("checks params and passes a valid request on", () => {
    const params = schemas.sessionPlayer;
    expect(
      run({ params: { player: "a" } }, { params }).next
    ).toHaveBeenCalled();
    const bad = run({ params: { other: 1 } }, { params });
    expect(bad.res.status).toHaveBeenCalledWith(400);
    expect(bad.next).not.toHaveBeenCalled();
  });

  it("treats a missing body as an empty object", () => {
    const { res } = run({}, { body: schemas.approve });
    expect(res.status).toHaveBeenCalledWith(400);
  });
});

describe("escapeRegex", () => {
  it("puts a backslash before every regular-expression special character", () => {
    expect(escapeRegex(".*+?^${}()|[]\\")).toBe(
      "\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\"
    );
  });
});
