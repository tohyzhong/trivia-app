import nodemailer from "nodemailer";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMailer } from "../utils/mail.js";
import {
  NOTHING,
  escapeHtml,
  formatTime,
  html,
  join,
  withBreaks
} from "../utils/mailMarkup.js";

const recordingTransport = () => {
  const sent = [];
  return { sent, sendMail: async (message) => sent.push(message) };
};

afterEach(() => vi.restoreAllMocks());

describe("escapeHtml", () => {
  it("turns markup characters into text", () => {
    expect(escapeHtml(`<a href="x" onclick='y'>&</a>`)).toBe(
      "&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;"
    );
  });

  it("reads a missing value as empty text", () => {
    expect(escapeHtml(undefined)).toBe("");
  });
});

describe("mail markup", () => {
  it("escapes an interpolated value and keeps the template text and nested markup as they are", () => {
    expect(html`<p>${"a<b"}</p>`.value).toBe("<p>a&lt;b</p>");
    expect(html`a${html`<b>${"&"}</b>`}z`.value).toBe("a<b>&amp;</b>z");
    expect(html`a${NOTHING}b`.value).toBe("ab");
  });

  it("joins escaped items with no separator unless one is given", () => {
    expect(join(["a<", "b"]).value).toBe("a&lt;b");
    expect(join(["a", "b"], ", ").value).toBe("a, b");
  });

  it("turns every kind of line break into <br> and escapes the text", () => {
    expect(withBreaks("<a>\nb\r\nc").value).toBe("&lt;a&gt;<br>b<br>c");
  });

  it("formats a time on a 12-hour clock to the minute", () => {
    const text = formatTime(new Date(2026, 0, 5, 15, 7, 42));

    expect(text).toMatch(/\b3:07(?!:)/);
    expect(text).toContain("2026");
  });
});

describe("createMailer", () => {
  it("hands the message to the transport from the configured sender", async () => {
    const transport = recordingTransport();
    const mailer = createMailer({ transport, from: "game@example.test" });

    const sent = await mailer.sendMail({
      to: "pat@example.test",
      subject: "Hi",
      html: "<p>x</p>"
    });

    expect(sent).toBe(true);
    expect(transport.sent).toEqual([
      {
        from: "game@example.test",
        to: "pat@example.test",
        subject: "Hi",
        text: undefined,
        html: "<p>x</p>"
      }
    ]);
  });

  it.each([
    ["a list", ["a@example.test", "b@example.test"]],
    ["a comma-separated string", "a@example.test, b@example.test"],
    ["a one-element list", ["a@example.test"]],
    ["a display-name form", "Pat <a@example.test>"],
    ["two @ signs", "a@b@c"],
    ["a missing address", undefined]
  ])("sends nothing and answers false for %s", async (_label, to) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const transport = recordingTransport();

    const sent = await createMailer({ transport }).sendMail({
      to,
      subject: "Hi",
      html: ""
    });

    expect(sent).toBe(false);
    expect(transport.sent).toHaveLength(0);
  });

  it("logs and answers false when the transport fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const transport = {
      sendMail: async () => {
        throw new Error("smtp down");
      }
    };

    const sent = await createMailer({ transport }).sendMail({
      to: "a@example.test",
      subject: "Hi"
    });

    expect(sent).toBe(false);
    expect(logged).toHaveBeenCalled();
  });
});

describe("sendAll", () => {
  it("tries every message and is true only when all were delivered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const transport = recordingTransport();
    const mailer = createMailer({ transport });

    expect(
      await mailer.sendAll([
        { to: "a@example.test", subject: "1" },
        { to: "b@example.test", subject: "2" }
      ])
    ).toBe(true);
    expect(
      await mailer.sendAll([
        { to: "bad", subject: "3" },
        { to: "c@example.test", subject: "4" }
      ])
    ).toBe(false);
    expect(transport.sent.map((message) => message.to)).toEqual([
      "a@example.test",
      "b@example.test",
      "c@example.test"
    ]);
  });
});

describe("the shared mailer", () => {
  it("builds one SMTP transport with 10 s timeouts and reuses it for every send", async () => {
    const send = vi.fn().mockResolvedValue({});
    const create = vi
      .spyOn(nodemailer, "createTransport")
      .mockReturnValue({ sendMail: send });
    vi.resetModules();

    const { mailer } = await import("../utils/mail.js");
    await mailer.sendMail({ to: "a@example.test", subject: "1" });
    await mailer.sendMail({ to: "b@example.test", subject: "2" });

    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
        connectionTimeout: 10_000,
        socketTimeout: 10_000
      })
    );
    expect(send).toHaveBeenCalledTimes(2);
  });
});
