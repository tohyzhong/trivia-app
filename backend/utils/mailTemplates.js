import { Markup, html, message, withBreaks } from "./mailMarkup.js";

const linkMail = (subject, { username, link }, body) =>
  message(
    subject,
    html`
      <p>Hi ${username},</p>
      <p>Click <a href="${link}">here</a> ${body}</p>
    `
  );

export const verifyEmail = ({ username, link }) =>
  message(
    "Please verify your email address",
    html`
      <p>Hello ${username},</p>
      <p>To verify your email address, click the link below:</p>
      <p><a href="${link}">Verify Email</a></p>
      <p>This link will expire in 1 hour.</p>
    `
  );

export const passwordReset = ({ username, link }) =>
  message(
    "Password Reset Request",
    html`
      <p>Hello ${username},</p>
      <p>To reset your password, click the link below:</p>
      <p><a href="${link}">Reset Password</a></p>
      <p>This link will expire in 10 minutes.</p>
    `
  );

export const changePasswordLink = (details) =>
  linkMail("Change Password Verification", details, "to change your password.");

export const changeEmailLink = (details) =>
  linkMail(
    "Change Email Verification",
    details,
    "to verify your new email address."
  );

export const deleteAccountLink = (details) =>
  linkMail(
    "Delete Account Verification",
    details,
    "to confirm account deletion."
  );

export const emailChangeNotice = ({ username }) =>
  message(
    "Email Change Notification",
    html`
      <p>Hi ${username},</p>
      <p>
        Your email address has been changed. If this was not you, please contact
        support.
      </p>
    `
  );

const CONTACT_STYLE = new Markup(`
        <style>
          body { font-family: Arial, sans-serif; margin: 0; padding: 0; background-color: #f9f9f9; }
          h2 { color: #4CAF50; }
          p { font-size: 16px; line-height: 1.5; }
          blockquote { border-left: 4px solid #4CAF50; padding-left: 15px; color: #555; font-style: italic; }
          footer { font-size: 12px; color: #888; margin-top: 20px; }
        </style>`);

export const contactReceipt = ({ name, subject, text }) =>
  message(
    `[Rizz Quiz Inquiry] ${subject}`,
    html`
      <html>
        <head>
          ${CONTACT_STYLE}
        </head>
        <body>
          <h2>Thank You for Contacting Us!</h2>
          <p>Dear ${name},</p>
          <p>
            Thank you for reaching out to Rizz Quiz! We have received your
            message and will get back to you as soon as possible.
          </p>
          <p><strong>Here’s a copy of your message:</strong></p>
          <p><strong>Subject:</strong> ${subject}</p>
          <p><strong>Message:</strong></p>
          <blockquote>${withBreaks(text)}</blockquote>
          <p>
            If you need immediate assistance, feel free to contact us again at
            <a href="mailto:therizzquiz@gmail.com">therizzquiz@gmail.com</a>.
          </p>
          <p>Best regards,<br />The Rizz Quiz Team</p>
          <hr />
          <footer>
            <p>
              If you didn't send this message or think this is an error, please
              ignore this email.
            </p>
          </footer>
        </body>
      </html>
    `
  );

/** `account` is the signed-in sender's username, or null for a visitor; `email` is the address they typed. */
export const contactInquiry = ({ name, account, email, subject, text }) =>
  message(
    `[Rizz Quiz Inquiry] ${subject}`,
    html`
      <html>
        <head>
          ${CONTACT_STYLE}
        </head>
        <body>
          <h2>New Inquiry from ${name}</h2>
          <p><strong>Username:</strong> ${account ?? "(not signed in)"}</p>
          <p><strong>Email:</strong> ${email}</p>
          <p><strong>Subject:</strong> ${subject}</p>
          <p><strong>Message:</strong></p>
          <blockquote>${withBreaks(text)}</blockquote>
          <p>This message was sent through the contact form on Rizz Quiz.</p>
          <hr />
          <footer>
            <p>
              Please reply to this email if you'd like to follow up with
              ${name}.
            </p>
          </footer>
        </body>
      </html>
    `
  );
