import { afterEach, describe, expect, it, vi } from "vitest";
import { mailer } from "../utils/mail.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";
import { DEFAULT_PASSWORD, createUser } from "./helpers/users.js";
import { concurrently } from "./helpers/concurrently.js";

afterEach(() => {
  delete process.env.RATE_LIMIT_FACTOR;
});

const note = (to) => ({ to, subject: "s", html: "<p>x</p>" });
const exhaust = async (address) => {
  for (let i = 0; i < 3; i++) await mailer.sendMail(note(address));
  mail.reset();
};
const changeEmail = (player, newEmail, ip = "10.9.0.1") =>
  request
    .post("/api/settings/change-email")
    .set("Cookie", player.cookie)
    .set("X-Forwarded-For", ip)
    .send({
      username: player.username,
      newEmail,
      currentPassword: DEFAULT_PASSWORD
    });

describe("mail from signed-in routes", () => {
  it("lets one account start no more than 3 change-email mails an hour", async () => {
    const player = await createUser();

    const statuses = [];
    for (let i = 0; i < 30; i++)
      statuses.push(
        (await changeEmail(player, `victim${i}@example.test`, `10.9.1.${i}`))
          .status
      );

    expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
    expect(statuses.slice(3).every((status) => status === 429)).toBe(true);
    expect(mail.sent.filter((m) => m.to.startsWith("victim"))).toHaveLength(3);
  });

  it("limits change-password and delete-account per account too", async () => {
    const player = await createUser();
    const ask = (route, i) =>
      request
        .post(`/api/settings/${route}`)
        .set("Cookie", player.cookie)
        .set("X-Forwarded-For", `10.9.2.${i}`)
        .send({ username: player.username, currentPassword: DEFAULT_PASSWORD });

    const statuses = [];
    for (let i = 0; i < 4; i++)
      statuses.push(
        (await ask(i % 2 ? "change-password" : "delete-account", i)).status
      );

    expect(statuses.slice(0, 3)).not.toContain(429);
    expect(statuses[3]).toBe(429);
  });

  it("sends nothing and answers 429 when the new address is capped", async () => {
    const player = await createUser();
    await exhaust("victim@example.test");

    const res = await changeEmail(player, "victim@example.test");

    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    expect(mail.sent).toHaveLength(0);
  });

  it("answers 429 with Retry-After, not 500, when a cap refuses a route's mail", async () => {
    const player = await createUser();
    await exhaust(player.email);

    for (const route of ["change-password", "delete-account"]) {
      const res = await request
        .post(`/api/settings/${route}`)
        .set("Cookie", player.cookie)
        .set("X-Forwarded-For", `10.9.3.${route.length}`)
        .send({ username: player.username, currentPassword: DEFAULT_PASSWORD });

      expect(res.status).toBe(429);
      expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
    }
  });
});

describe("mail from open routes", () => {
  it("answers 429 to the contact form when the admin inbox cap refuses it", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.05";
    for (let i = 0; i < 3; i++)
      await mailer.sendMail(note("therizzquiz@gmail.com"));

    const res = await request
      .post("/api/settings/contact")
      .set("X-Forwarded-For", "10.9.4.1")
      .send({
        name: "Pat",
        email: "pat@example.test",
        subject: "Hi",
        message: "Hello"
      });

    expect(res.status).toBe(429);
    expect(Number(res.headers["retry-after"])).toBeGreaterThan(0);
  });

  it("answers a reset request 200 and sends nothing when the recipient cap was used up by other routes", async () => {
    const victim = await createUser();
    await exhaust(victim.email);

    const res = await request
      .post("/api/auth/forgotpassword")
      .set("X-Forwarded-For", "10.9.5.1")
      .send({ email: victim.email });

    expect(res.status).toBe(200);
    expect(mail.to(victim.email)).toHaveLength(0);
  });
});

describe("mailer caps", () => {
  it("sends none of a batch when one recipient is capped", async () => {
    await exhaust("capped@example.test");

    const delivered = await mailer.sendAll([
      note("fresh@example.test"),
      note("capped@example.test")
    ]);

    expect(delivered).toBe(false);
    expect(mail.sent).toHaveLength(0);
    expect(await mailer.sendMail(note("fresh@example.test"))).toBe(true);
  });

  it("keeps a hard daily ceiling that optional mail reaches first", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    const send = (to, optional) => mailer.sendMail({ ...note(to), optional });

    for (let i = 0; i < 4; i++) await send(`a${i}@example.test`, false);

    expect(await send("optional@example.test", true)).toBe(false);
    expect(await send("essential@example.test", false)).toBe(true);
    expect(await send("over@example.test", false)).toBe(false);
  });

  it("does not count refused mail towards the daily total", async () => {
    process.env.RATE_LIMIT_FACTOR = "0.01";
    await mailer.sendMail(note("same@example.test"));
    for (let i = 0; i < 10; i++)
      await mailer.sendMail(note("same@example.test"));

    const results = await concurrently(4, (i) =>
      mailer.sendMail(note(`other${i}@example.test`))
    );

    expect(results).toEqual([true, true, true, true]);
  });
});

describe("the notice to the old address after an email change", () => {
  const NEW_ADDRESS = "moved@example.test";

  it("is sent even when the old address already used its hourly mail cap", async () => {
    const player = await createUser();
    await changeEmail(player, NEW_ADDRESS);
    const token = tokenFromMail(mail.to(NEW_ADDRESS).at(-1));
    await exhaust(player.email);

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "change-email" });

    expect(res.status).toBe(200);
    expect(mail.to(player.email)).toHaveLength(1);
  });

  it("is logged as an error when it still cannot be delivered, and the change stands", async () => {
    const player = await createUser();
    await changeEmail(player, NEW_ADDRESS);
    const token = tokenFromMail(mail.to(NEW_ADDRESS).at(-1));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mail.rejectNext();

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "change-email" });

    const messages = logged.mock.calls.map(([first]) => String(first));
    logged.mockRestore();
    expect(res.status).toBe(200);
    expect(messages.some((line) => /email change notice/i.test(line))).toBe(
      true
    );
    expect(mail.to(player.email)).toHaveLength(0);
  });

  it("still counts against the daily ceiling", async () => {
    const player = await createUser();
    await changeEmail(player, NEW_ADDRESS);
    const token = tokenFromMail(mail.to(NEW_ADDRESS).at(-1));
    process.env.RATE_LIMIT_FACTOR = "0.01";
    for (let i = 0; i < 5; i++)
      await mailer.sendMail(note(`day${i}@example.test`));
    mail.reset();

    const res = await request
      .post("/api/settings/verify-action")
      .send({ token, action: "change-email" });

    expect(res.status).toBe(200);
    expect(mail.to(player.email)).toHaveLength(0);
  });
});
