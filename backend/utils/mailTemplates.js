import {
  Markup,
  NOTHING,
  formatTime,
  html,
  join,
  message,
  withBreaks
} from "./mailMarkup.js";

const capitalised = (text) =>
  String(text).charAt(0).toUpperCase() + String(text).slice(1);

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

export const mfaEnrolLink = ({ username, link }) =>
  message(
    "Set up your authenticator app",
    html`
      <p>Hello ${username},</p>
      <p>
        Your staff account was signed in to with its password. To set up the
        authenticator app that staff accounts need, click the link below:
      </p>
      <p><a href="${link}">Set up two-step sign-in</a></p>
      <p>
        This link will expire in 30 minutes. If this was not you, change your
        password.
      </p>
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

const chatLines = (chat) =>
  chat === null
    ? NOTHING
    : join(
        chat.length
          ? chat.map(
              (line) =>
                html`<div>
                  <b>[${formatTime(new Date(line.timestamp))}]</b>
                  ${line.message}
                </div>`
            )
          : [html`<div>(No messages found)</div>`]
      );

const reportBody = (
  { reported, reporter, source, reasons, chat },
  extra
) => html`
  <div style="font-family: Arial, sans-serif; padding: 16px;">
    <h2>New Report Submitted</h2>
    <p><strong>Reported User:</strong> ${reported}</p>
    <p><strong>Reporter:</strong> ${reporter}</p>
    <p><strong>Source:</strong> ${capitalised(source)}</p>
    <p><strong>Reasons:</strong> ${reasons.join(", ")}</p>
    <p><strong>Time:</strong> ${formatTime()}</p>
    ${extra.counts}
    <h3>Chat History:</h3>
    <div style="background-color: #f2f2f2; padding: 12px; border-radius: 6px;">
      ${chatLines(chat)}
    </div>
    ${extra.closing}
  </div>
`;

/** `counts` lists one line per report reason with its total; `chat` is the reported user's lobby messages, or null. */
export const reportForAdmin = (details) =>
  message(
    `User Report: ${details.reported}`,
    reportBody(details, {
      counts: html`<p>
        <strong>Total Reports:</strong><br />${join(details.counts, "<br />")}
      </p>`,
      closing: NOTHING
    })
  );

export const reportConfirmation = (details) =>
  message(
    `User Report Confirmation: ${details.reported}`,
    reportBody(details, {
      counts: NOTHING,
      closing: html`<p
        style="margin-top: 24px; font-style: italic; color: #4caf50;"
      >
        Thank you for keeping our community safe!
      </p>`
    })
  );

// "game" bans end the account's play; "chat" bans end its chat. The wording differs only by that word.
const banWords = ({ kind, unban }) => ({
  title: `${kind === "chat" ? "Chat " : ""}${unban ? "Unb" : "B"}an`,
  done: `${unban ? "Unb" : "B"}anned`,
  state: `${kind === "chat" ? "chat " : ""}${unban ? "Un" : ""}banned`
});

export const banForAdmin = (details) => {
  const { title, done } = banWords(details);
  return message(
    `${title} Report: ${details.bannedUser}`,
    html`
      <div style="font-family: Arial, sans-serif; padding: 16px;">
        <h2>${title} Issue Confirmation</h2>
        <p><strong>${done} User:</strong> ${details.bannedUser}</p>
        <p><strong>${done} By:</strong> ${details.bannedBy}</p>
        <p><strong>Reason:</strong> ${details.reason}</p>
        <p><strong>Time:</strong> ${formatTime()}</p>
      </div>
    `
  );
};

export const banNotice = (details) => {
  const { title, state } = banWords(details);
  const appeal = details.unban
    ? NOTHING
    : html`<p style="margin-top: 24px; font-style: italic; color: #ff0000;">
        If you believe this was a mistake, please contact support to clarify.
      </p>`;
  return message(
    `${title} Notice: ${details.bannedUser}`,
    html`
      <div style="font-family: Arial, sans-serif; padding: 16px;">
        <h2>${title} Notice</h2>
        <p>
          <strong>
            Your account has been ${state}
            ${details.kind === "chat" ? "on" : "from"} The Rizz Quiz
          </strong>
        </p>
        <p><strong>Username:</strong> ${details.bannedUser}</p>
        <p><strong>Reason:</strong> ${details.reason}</p>
        <p><strong>Time:</strong> ${formatTime()}</p>
        ${appeal}
      </div>
    `
  );
};
