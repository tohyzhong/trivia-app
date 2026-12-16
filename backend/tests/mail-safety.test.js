import nodemailer from "nodemailer";
import { describe, expect, it, vi } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";

const ADMIN = "therizzquiz@gmail.com";

const report = (cookie, body) =>
  request
    .post("/api/profile/report")
    .set("Cookie", cookie)
    .send({
      reported: "someone",
      source: "profile",
      reasons: ["Spam"],
      ...body
    });

describe("copies to an account's own address", () => {
  it("sends a contact copy only when the account is verified", async () => {
    const unverified = await createUser({
      email: "typed@example.com",
      verified: false
    });

    const res = await request
      .post("/api/settings/contact")
      .set("Cookie", unverified.cookie)
      .send({
        name: "Pat",
        email: "typed@example.com",
        subject: "Hi",
        message: "Hello"
      });

    expect(res.status).toBe(200);
    expect(mail.sent.map((message) => message.to)).toEqual([ADMIN]);
  });

  it("sends no report mail for an unverified reporter", async () => {
    await createUser({ username: "someone" });
    const unverified = await createUser({
      email: "typed@example.com",
      verified: false
    });

    const res = await report(unverified.cookie, {});

    expect(res.status).toBe(403);
    expect(mail.sent).toEqual([]);
  });

  it("sends the report confirmation to a verified reporter", async () => {
    await createUser({ username: "someone" });

    await report(fixtures.basic.cookie, {});

    expect(mail.sent.map((message) => message.to).sort()).toEqual(
      [ADMIN, fixtures.basic.email].sort()
    );
  });
});

describe("report body", () => {
  it.each([
    ["an unknown reason", { reasons: ["Not a reason"] }],
    ["no reasons", { reasons: [] }],
    ["a reason that is not text", { reasons: [{ $ne: 1 }] }],
    ["a repeated reason list", { reasons: Array(5).fill("Spam") }],
    ["an unknown source", { source: "elsewhere" }],
    ["an oversized lobby id", { source: "lobby", lobbyId: "x".repeat(500) }],
    ["an oversized username", { reported: "x".repeat(500) }],
    ["an extra field", { to: "victim@example.com" }]
  ])("answers 400 and sends nothing for %s", async (_label, body) => {
    await createUser({ username: "someone" });

    const res = await report(fixtures.basic.cookie, body);

    expect(res.status).toBe(400);
    expect(mail.sent).toHaveLength(0);
  });

  it("accepts every reason the report form offers", async () => {
    await createUser({ username: "someone" });

    const res = await report(fixtures.basic.cookie, {
      source: "lobby",
      lobbyId: null,
      reasons: [
        "Inappropriate Username",
        "Cheating",
        "Harassment or Abusive Communications",
        "Spam"
      ]
    });

    expect(res.status).toBe(200);
  });
});

describe("meme image in moderation mail", () => {
  const approveMeme = async (question, correctOption = "Sigma") => {
    await createUser({ username: "author", email: "author@example.com" });
    const stored = await KnowledgeQuestion.create({
      question,
      correctOption,
      difficulty: 1,
      approved: false,
      createdBy: "author"
    });
    await request
      .put(`/api/questions/approve-knowledge/${stored._id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({ difficulty: 2 });
    return mail.to("author@example.com")[0].html;
  };

  it.each([
    "javascript:alert(1)",
    "javascript:alert('https://cdn.example.test/m.jpg')",
    "data:text/html,x",
    "meme1.jpg"
  ])("does not render %s as an image", async (src) => {
    expect(await approveMeme(src)).not.toContain("<img");
  });

  it.each(["https", "http"])("renders an %s image", async (scheme) => {
    const address = `${scheme}://cdn.example.test/m.jpg`;

    expect(await approveMeme(address)).toContain(`src="${address}"`);
  });

  it("keeps an attribute-breakout payload inside the attribute and the text", async () => {
    const payload = 'x" onerror="alert(1)';

    const html = await approveMeme(`https://e.test/${payload}`, payload);

    expect(html).toContain("<img");
    expect(html).not.toContain('" onerror="');
    expect(html).toContain("&quot; onerror=&quot;alert(1)");
  });
});

describe("header injection", () => {
  // Builds the message nodemailer would send and returns its header block.
  const headersOf = async (message) => {
    const transport = nodemailer.createTransport({
      streamTransport: true,
      buffer: true,
      newline: "unix"
    });
    const info = await transport.sendMail({
      from: "game@example.test",
      ...message
    });
    return info.message.toString().split("\n\n")[0];
  };
  const BREAKOUT = "Hi\r\nBcc: victim@example.test";

  it("keeps a contact subject on one header line", async () => {
    await request.post("/api/settings/contact").send({
      name: "Pat",
      email: "pat@example.com",
      subject: BREAKOUT,
      message: "Hello"
    });

    expect(mail.sent).toHaveLength(1);
    const headers = await headersOf(mail.sent[0]);
    expect(headers).not.toMatch(/^Bcc:/im);
    expect(headers).toContain("Subject:");
  });

  it("keeps a reported username on one header line", async () => {
    await createUser({ username: `bad${"\r\n"}Bcc: v@victim` });

    const res = await report(fixtures.basic.cookie, {
      reported: `bad${"\r\n"}Bcc: v@victim`
    });

    expect(res.status).toBe(200);
    expect(mail.sent.length).toBeGreaterThan(0);
    for (const message of mail.sent)
      expect(await headersOf(message)).not.toMatch(/^Bcc:/im);
  });
});

describe("loading the templates", () => {
  it("does not build the SMTP transport", async () => {
    const create = vi.spyOn(nodemailer, "createTransport");
    vi.resetModules();

    await import("../utils/mailTemplates.js");
    await import("../utils/questionMailTemplates.js");

    expect(create).not.toHaveBeenCalled();
    create.mockRestore();
  });
});
