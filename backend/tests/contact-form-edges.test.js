import { afterEach, describe, expect, it, vi } from "vitest";
import { ADMIN_ADDRESS, mailer } from "../utils/mail.js";
import { mail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

afterEach(() => {
  delete process.env.RATE_LIMIT_FACTOR;
  vi.restoreAllMocks();
});

const contact = (cookie) => {
  const req = request.post("/api/settings/contact");
  if (cookie) req.set("Cookie", cookie);
  return req.send({
    name: "Pat",
    email: "pat@example.com",
    subject: "Hi",
    message: "Hello"
  });
};

describe("contact form answers", () => {
  it("tells the visitor to try again later when the admin mail cannot be delivered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mail.rejectNext();

    const res = await contact(null);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      message: "Failed to send message. Please try again later.",
      error: "Server error"
    });
  });

  it("sends the copy to the player as mail that gives way first to the daily ceiling", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.RATE_LIMIT_FACTOR = "0.01";
    const owner = await createUser({ email: "owner@example.com" });
    // MAILS_PER_DAY 450 and OPTIONAL_MAILS_PER_DAY 400 at factor 0.01 give 5 and 4 (rounded).
    // With 3 of the day's mails used, the admin mail is the 4th and the copy would be the 5th.
    for (let i = 0; i < 3; i++)
      await mailer.sendMail({
        to: `used${i}@example.test`,
        subject: "s",
        html: "<p>x</p>"
      });
    mail.reset();

    const res = await contact(owner.cookie);

    expect(res.status).toBe(200);
    expect(res.body.mailSent).toBe(false);
    expect(mail.sent.map((message) => message.to)).toEqual([ADMIN_ADDRESS]);
  });
});
