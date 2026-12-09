import nodemailer from "nodemailer";
import { describe, expect, it } from "vitest";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const ADMIN = "therizzquiz@gmail.com";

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
});
