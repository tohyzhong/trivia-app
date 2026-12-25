import nodemailer from "nodemailer";
import dotenv from "dotenv";
import { mailRefusals } from "./http.js";
import { DAY, HOUR, claim } from "./limits.js";
dotenv.config();

/** The one inbox the game mails on its own behalf (inquiries, reports, ban records). */
export const ADMIN_ADDRESS = "therizzquiz@gmail.com";

// A single mailbox: no list separators, no display-name or group syntax, nothing nodemailer would split into more recipients.
const SINGLE_ADDRESS = /^[^\s,;<>"():\\[\]@]+@[^\s,;<>"():\\[\]@]+$/;

// Mails per address per hour; the admin inbox takes the game's own reports, so it gets a wider cap.
const MAILS_PER_RECIPIENT = 3;
const MAILS_PER_ADMIN = 60;
// Mails per day for the whole app: a hard ceiling just under the sending provider's quota of 500,
// and a lower one that only mail marked `optional` meets, so sign-up and recovery mail can still use
// the last part of the day's quota.
const MAILS_PER_DAY = 450;
const OPTIONAL_MAILS_PER_DAY = 400;

const isMailbox = (to) => typeof to === "string" && SINGLE_ADDRESS.test(to);

function capsOf({ to, optional = false, security = false }) {
  const address = to.toLowerCase();
  const day = [
    "mail-day",
    optional ? OPTIONAL_MAILS_PER_DAY : MAILS_PER_DAY,
    DAY
  ];
  // A security notice (the old address after an email change) must still reach its owner when
  // other mail used up the address's hourly cap; only the daily ceiling can refuse it.
  if (security) return [day];
  return [
    [
      `mail-to:${address}`,
      address === ADMIN_ADDRESS ? MAILS_PER_ADMIN : MAILS_PER_RECIPIENT,
      HOUR
    ],
    day
  ];
}

// True when a cap refuses these mails; none of them counts then. The wait is left on the request
// (`res.locals`), so a route's failure answer becomes a 429.
function refusedByCaps(messages) {
  const result = claim(messages.filter((m) => isMailbox(m.to)).flatMap(capsOf));
  if (result.allowed) return false;
  const locals = mailRefusals.getStore();
  if (locals)
    locals.mailRetryAfter = Math.max(
      locals.mailRetryAfter ?? 0,
      result.retryAfter
    );
  console.error("Mail not sent: a sending cap was reached");
  return true;
}

/**
 * Wraps a transport (an object with `sendMail(message)`) in the game's sending rules: one recipient
 * per call, caps per address and per day (a mail over a cap is not sent and answers `false`), and a
 * delivery failure is logged and answered with `false` instead of thrown, so a route that already
 * wrote to the database can still answer with what it did.
 */
export function createMailer({ transport, from }) {
  let current = transport;

  async function deliver({ to, subject, text, html, attachments }) {
    try {
      if (!isMailbox(to))
        throw new TypeError("a mail goes to exactly one address");
      await current.sendMail({ from, to, subject, text, html, attachments });
      return true;
    } catch (err) {
      console.error("Error sending email:", err);
      return false;
    }
  }

  return {
    async sendMail(message) {
      return refusedByCaps([message]) ? false : deliver(message);
    },
    /** Sends each message in order, or none when a cap refuses any of them; `true` only when every one was delivered. */
    async sendAll(messages) {
      if (refusedByCaps(messages)) return false;
      let delivered = true;
      for (const message of messages)
        delivered = (await deliver(message)) && delivered;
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
