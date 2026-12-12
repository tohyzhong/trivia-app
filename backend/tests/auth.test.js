import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import Profile from "../models/Profile.js";
import { signLink } from "../utils/links.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const EMAIL = "therizzquiz@gmail.com";

// Registration
describe("Authentication: Registration", () => {
  it("should register a new user and email a working verification link", async () => {
    const response = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "testuser",
      password: "Testpassword123"
    });
    expect(response.status).toBe(201);

    expect(await User.countDocuments({ username: "testuser" })).toBe(1);
    expect(await Profile.countDocuments({ username: "testuser" })).toBe(1);
    expect(mail.to(EMAIL)).toHaveLength(1);

    const token = tokenFromMail(mail.to(EMAIL)[0]);
    const verify = await request.post("/api/auth/verify").send({ token });
    expect(verify.status).toBe(200);
    expect((await User.findOne({ username: "testuser" })).verified).toBe(true);
  });

  it("answers 201 with mailSent false and keeps the new user and profile when the verification email fails", async () => {
    mail.rejectNext();
    const response = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "testuser",
      password: "Testpassword123"
    });
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      message: "User registered",
      mailSent: false
    });

    expect(await User.countDocuments({ username: "testuser" })).toBe(1);
    expect(await Profile.countDocuments({ username: "testuser" })).toBe(1);
  });

  it("fails if required fields are missing", async () => {
    const res = await request.post("/api/auth/register").send({});
    expect(res.status).toBe(400);
  });

  it("fails if email already exists", async () => {
    await createUser({ username: "uniqueuser", email: EMAIL });
    const res = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "anotheruser",
      password: "Testpass1"
    });
    expect(res.status).toBe(400);
  });

  it("fails if username already exists", async () => {
    await createUser({ username: "duplicateuser", email: EMAIL });
    const res = await request.post("/api/auth/register").send({
      email: "test@gmail.com",
      username: "duplicateuser",
      password: "Testpass1"
    });
    expect(res.status).toBe(400);
  });

  it("fails if password too short", async () => {
    const res = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "shortuser",
      password: "Tes1"
    });
    expect(res.status).toBe(400);
  });

  it("fails if password has no uppercase", async () => {
    const res = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "noupperuser",
      password: "testpass1"
    });
    expect(res.status).toBe(400);
  });

  it("fails if password has no number", async () => {
    const res = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "nonumberuser",
      password: "Testpass"
    });
    expect(res.status).toBe(400);
  });

  it("fails if username not 5-16 characters", async () => {
    const res = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "a",
      password: "Testpass1"
    });
    expect(res.status).toBe(400);

    const res2 = await request.post("/api/auth/register").send({
      email: EMAIL,
      username: "abcdefghijklmnopqrstuvwxyz",
      password: "Testpass1"
    });
    expect(res2.status).toBe(400);
  });
});

// Login/Logout
describe("Authentication: Login/Logout", () => {
  it("logs in with correct credentials and starts a session for that user", async () => {
    const { username, password, email } = await createUser({
      username: "testuser"
    });
    const res = await request
      .post("/api/auth/login")
      .send({ username, password });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      email,
      verified: true,
      role: "user",
      chatBan: false,
      gameBan: false
    });

    const session = await request
      .get("/api/auth/verify-token")
      .set("Cookie", res.headers["set-cookie"]);
    expect(session.status).toBe(200);
    expect(session.body.username).toBe(username);
  });

  it("fails login with wrong password", async () => {
    const { username } = await createUser({ username: "testuser" });
    const res = await request.post("/api/auth/login").send({
      username,
      password: "Wrongpass1"
    });
    expect(res.status).toBe(401);
  });

  it("fails login with wrong username", async () => {
    const { password } = await createUser({ username: "testuser" });
    const res = await request.post("/api/auth/login").send({
      username: "notexist",
      password
    });
    expect(res.status).toBe(401);
  });

  it.each([
    [
      "an operator object as username",
      { username: { $ne: "" }, password: "x" }
    ],
    ["a number as password", { username: "testuser", password: 12345678 }],
    ["an object as password", { username: "testuser", password: { a: 1 } }],
    ["an array as username", { username: ["testuser"], password: "x" }],
    ["no password", { username: "testuser" }],
    ["an unexpected extra field", { username: "testuser", password: "x", a: 1 }]
  ])("refuses a login with %s and sets no cookie", async (_, body) => {
    await createUser({ username: "testuser" });
    const res = await request.post("/api/auth/login").send(body);
    expect(res.status).toBe(400);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });

  it("clears cookies on logout", async () => {
    const res = await request.post("/api/auth/logout");
    const cookies = res.headers["set-cookie"];
    expect(cookies.some((c) => c.includes("token=;"))).toBe(true);
  });
});

// Password Reset
describe("Authentication: Password Reset", () => {
  it("sends forgot password email if email exists", async () => {
    await createUser({ email: EMAIL });
    const res = await request.post("/api/auth/forgotpassword").send({
      email: EMAIL
    });
    expect(res.status).toBe(200);
    expect(mail.to(EMAIL)).toHaveLength(1);
    expect(tokenFromMail(mail.to(EMAIL)[0])).toBeTruthy();
  });

  it("fails forgot password for nonexistent email", async () => {
    const res = await request.post("/api/auth/forgotpassword").send({
      email: "random@gmail.com"
    });
    expect(res.status).toBe(404);
  });

  it("reports an error and sends nothing when the reset email cannot be delivered", async () => {
    await createUser({ email: EMAIL });
    mail.rejectNext();
    const res = await request.post("/api/auth/forgotpassword").send({
      email: EMAIL
    });
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Server error" });
  });

  it("fails /verifyreset with invalid token", async () => {
    const res = await request
      .post("/api/auth/verifyreset")
      .send({ token: "invalidtoken" });
    expect(res.status).toBe(400);
  });

  it("verifies reset token and resets password (fail and succeed)", async () => {
    const { username } = await createUser({ email: EMAIL });
    await request.post("/api/auth/forgotpassword").send({ email: EMAIL });
    const token = tokenFromMail(mail.to(EMAIL)[0]);

    const verify = await request.post(`/api/auth/verifyreset`).send({ token });
    expect(verify.status).toBe(200);

    // too short
    let res = await request.post("/api/auth/resetpassword").send({
      token,
      password: "a"
    });
    expect(res.status).toBe(400);

    // no uppercase
    res = await request.post("/api/auth/resetpassword").send({
      token,
      password: "newpass1"
    });
    expect(res.status).toBe(400);

    // no number
    res = await request.post("/api/auth/resetpassword").send({
      token,
      password: "Newpass"
    });
    expect(res.status).toBe(400);

    // valid reset
    res = await request.post("/api/auth/resetpassword").send({
      token,
      password: "Newpass1"
    });
    expect(res.status).toBe(200);

    const login = await request
      .post("/api/auth/login")
      .send({ username, password: "Newpass1" });
    expect(login.status).toBe(200);
  });
});

// Email Verification
describe("Authentication: Email Verification", () => {
  it("sends verification email with valid username", async () => {
    await createUser({ username: "testuser", email: EMAIL, verified: false });
    const res = await request.post("/api/auth/send-verification-email").send({
      username: "testuser"
    });
    expect(res.status).toBe(200);
    expect(mail.to(EMAIL)).toHaveLength(1);
    expect(tokenFromMail(mail.to(EMAIL)[0])).toBeTruthy();
  });

  it("fails to send verification email with invalid username", async () => {
    const res = await request
      .post("/api/auth/send-verification-email")
      .send({ username: "nouser" });
    expect(res.status).toBe(500);
    expect(res.body.error).toBe("Server error");
  });

  it("verifies email with valid token", async () => {
    await createUser({ username: "testuser", email: EMAIL, verified: false });
    await request
      .post("/api/auth/send-verification-email")
      .send({ username: "testuser" });
    const token = tokenFromMail(mail.to(EMAIL)[0]);

    const res = await request.post("/api/auth/verify").send({ token });
    expect(res.status).toBe(200);
    expect((await User.findOne({ username: "testuser" })).verified).toBe(true);
  });

  it("fails verification with invalid token", async () => {
    const res = await request
      .post("/api/auth/verify")
      .send({ token: "badtoken" });
    expect(res.status).toBe(400);
  });
});

// Reset and verification mail go to one address, taken from a plain string
describe("Authentication: mail address inputs", () => {
  const ATTACKER = "attacker@evil.test";

  it.each([
    ["an array", [EMAIL, ATTACKER]],
    ["an object", { $ne: null }],
    ["a number", 7],
    ["an empty string", ""],
    ["missing", undefined]
  ])(
    "forgotpassword refuses an email that is %s and mails nobody",
    async (_, email) => {
      await createUser({ email: EMAIL });
      const res = await request
        .post("/api/auth/forgotpassword")
        .send({ email });
      expect(res.status).toBe(400);
      expect(mail.sent).toHaveLength(0);
    }
  );

  it.each([
    ["an array", ["testuser", "other"]],
    ["an object", { $ne: null }],
    ["an empty string", ""],
    ["missing", undefined]
  ])(
    "send-verification-email refuses a username that is %s and mails nobody",
    async (_, username) => {
      await createUser({ username: "testuser", email: EMAIL, verified: false });
      const res = await request
        .post("/api/auth/send-verification-email")
        .send({ username });
      expect(res.status).toBe(400);
      expect(mail.sent).toHaveLength(0);
    }
  );

  it("resetpassword refuses a reset link whose subject is a list and changes no password", async () => {
    const victim = await createUser({ email: EMAIL });
    const token = signLink(
      "reset",
      { sub: [victim.id, ATTACKER], ph: "x" },
      "10m"
    );
    const res = await request
      .post("/api/auth/resetpassword")
      .send({ token, password: "Hacked12345" });
    expect(res.status).toBe(400);

    const login = await request
      .post("/api/auth/login")
      .send({ username: victim.username, password: "Hacked12345" });
    expect(login.status).toBe(401);
  });
});
