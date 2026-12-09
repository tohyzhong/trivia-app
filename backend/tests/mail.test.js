import { describe, expect, it } from "vitest";
import User from "../models/User.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const ADMIN = "therizzquiz@gmail.com";
const MARKUP =
  '<script>alert(1)</script><a href="https://evil.example/x">go</a>';

// The injected markup must reach the sent HTML as inert text.
const expectInert = (html) => {
  expect(html).not.toContain("<script>");
  expect(html).not.toContain('<a href="https://evil.example/x">');
  expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
};

const contact = (cookie, body = {}) => {
  const req = request.post("/api/settings/contact");
  if (cookie) req.set("Cookie", cookie);
  return req.send({
    name: "Pat",
    email: "pat@example.com",
    subject: "Hi",
    message: "Hello",
    ...body
  });
};

describe("contact form mail", () => {
  it("escapes markup in the name, subject and message of both mails", async () => {
    const owner = await createUser({ email: "owner@example.com" });

    const res = await contact(owner.cookie, {
      name: MARKUP,
      subject: MARKUP,
      message: MARKUP
    });

    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(2);
    for (const { html } of mail.sent) expectInert(html);
  });

  it("mails the admin address and the signed-in user's own address, never the body's", async () => {
    const owner = await createUser({ email: "owner@example.com" });

    await contact(owner.cookie, { email: "victim@example.com" });

    expect(mail.sent.map((message) => message.to).sort()).toEqual(
      [ADMIN, "owner@example.com"].sort()
    );
  });

  it("mails only the admin address for a visitor who is not signed in", async () => {
    const res = await contact(null, { email: "victim@example.com" });

    expect(res.status).toBe(200);
    expect(mail.sent.map((message) => message.to)).toEqual([ADMIN]);
  });

  it("rejects a recipient list in the body and sends nothing", async () => {
    const res = await contact(null, { to: ["a@example.com", "b@example.com"] });

    expect(res.status).toBe(400);
    expect(mail.sent).toHaveLength(0);
  });

  it("answers 500 when the admin mail cannot be delivered", async () => {
    mail.rejectNext();

    const res = await contact(null);

    expect(res.status).toBe(500);
  });
});

describe("a mail failure after a database write", () => {
  it("keeps the new account and answers 201 with mailSent false at registration", async () => {
    mail.rejectNext();

    const res = await request.post("/api/auth/register").send({
      email: "fresh@example.com",
      username: "freshuser",
      password: "Testpassword123"
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ message: "User registered", mailSent: false });
    expect(await User.countDocuments({ username: "freshuser" })).toBe(1);
  });

  it("reports mailSent true when the mail goes out", async () => {
    const res = await request.post("/api/auth/register").send({
      email: "fresh@example.com",
      username: "freshuser",
      password: "Testpassword123"
    });

    expect(res.body.mailSent).toBe(true);
  });
});
