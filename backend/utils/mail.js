import nodemailer from "nodemailer";
import dotenv from "dotenv";
dotenv.config();

/** The one inbox the game mails on its own behalf (inquiries, reports, ban records). */
export const ADMIN_ADDRESS = "therizzquiz@gmail.com";

// A single mailbox: no list separators, no display-name or group syntax, nothing nodemailer would split into more recipients.
const SINGLE_ADDRESS = /^[^\s,;<>"():\\[\]]+@[^\s,;<>"():\\[\]]+$/;

/**
 * Wraps a transport (an object with `sendMail(message)`) in the game's sending rules: one recipient
 * per call, and a delivery failure is logged and answered with `false` instead of thrown, so a route
 * that already wrote to the database can still answer with what it did.
 */
export function createMailer({ transport, from }) {
  let current = transport;

  async function sendMail({ to, subject, text, html }) {
    try {
      if (typeof to !== "string" || !SINGLE_ADDRESS.test(to))
        throw new TypeError("a mail goes to exactly one address");
      await current.sendMail({ from, to, subject, text, html });
      return true;
    } catch (err) {
      console.error("Error sending email:", err);
      return false;
    }
  }

  return {
    sendMail,
    /** Sends each message in order; `true` only when every one was delivered. */
    async sendAll(messages) {
      let delivered = true;
      for (const message of messages)
        delivered = (await sendMail(message)) && delivered;
      return delivered;
    },
    /** Swaps the transport: the seam for tests and the local mail outbox. */
    setTransport(next) {
      current = next;
    }
  };
}

// Built once, at load: nodemailer opens a connection per send and the timeouts keep a stalled SMTP server from holding a request.
const smtpTransport = nodemailer.createTransport({
  service: "gmail",
  port: 587,
  secure: false,
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  connectionTimeout: 10_000,
  socketTimeout: 10_000
});

export const mailer = createMailer({
  transport: smtpTransport,
  from: process.env.EMAIL_USER
});
