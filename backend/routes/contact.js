import { serverError } from "../utils/http.js";
import { ADMIN_ADDRESS, mailer } from "../utils/mail.js";
import { contactInquiry, contactReceipt } from "../utils/mailTemplates.js";
import { resolveSession, sessionCookieName } from "../utils/session.js";
import { schemas, validate } from "../utils/validate.js";

const NOT_SENT = "Failed to send message. Please try again later.";

// Only a verified user's own address gets a copy: the body names no recipient, and the address of
// an unverified account is whatever its owner typed. `true` when there is no copy to send.
const sendReceipt = (account, content) =>
  account?.verified
    ? mailer.sendMail({
        to: account.email,
        optional: true,
        ...contactReceipt(content)
      })
    : true;

async function sendContactMessage(req, res) {
  const { name, email, subject, message } = req.body;

  try {
    // The route is open to visitors; a signed-in sender is identified by the session, never by the body.
    const session = await resolveSession(req.cookies?.[sessionCookieName()]);
    const account = session?.user ?? null;

    const inquirySent = await mailer.sendMail({
      to: ADMIN_ADDRESS,
      ...contactInquiry({
        name,
        account: account?.username ?? null,
        email: account?.email ?? email,
        subject,
        text: message
      })
    });
    if (!inquirySent)
      return serverError(res, new Error("inquiry mail not sent"), NOT_SENT);

    const mailSent = await sendReceipt(account, {
      name,
      subject,
      text: message
    });

    return res
      .status(200)
      .json({ message: "Message sent successfully", mailSent });
  } catch (error) {
    return serverError(res, error, NOT_SENT);
  }
}

/** The handlers of `POST /settings/contact`, the contact form. */
export const contactRoute = [
  validate({ body: schemas.contact }),
  sendContactMessage
];
