import { NOTHING, html, message } from "./mailMarkup.js";
import { mailCid } from "./picturePath.js";

const reasonBlock = (reason) =>
  typeof reason === "string" && reason.trim()
    ? html`<h4>Reason:</h4>
        <p
          style="background-color: #f8f8f8; padding: 10px; border-left: 4px solid #dc3545;"
        >
          ${reason}
        </p>`
    : NOTHING;

// An uploaded picture travels with the mail, which cannot load a path of the API. Of the other
// stored values only an http(s) address is a picture the mail can load.
const memeImage = (stored) => {
  const cid = mailCid(stored);
  if (!cid && !/^https?:\/\//.test(stored)) return NOTHING;
  return html`<img
    src="${cid ? `cid:${cid}` : stored}"
    alt="Meme Question Image"
    style="max-width: 150px; height: auto; border-radius: 8px;"
  />`;
};

const questionMail = (subject, heading, color, parts) =>
  message(
    subject,
    html`
      <div style="font-family: Arial, sans-serif; color: #333;">
        <h2 style="color: ${color};">${heading}</h2>
        <p>Hi <strong>${parts.username}</strong>,</p>
        ${parts.body}
      </div>
    `
  );

/** The moderation mails below take the contributor's `username` and the stored question `q` (classic or knowledge). */
export const questionApproved = ({ type, username, q }) => {
  const details =
    type === "classic"
      ? html`<li><strong>Question:</strong> ${q.question}</li>
          <li><strong>Category:</strong> ${q.category}</li>
          <li><strong>Difficulty:</strong> ${q.difficulty}</li>`
      : html`<li>
            <p><strong>Meme Name:</strong> ${q.correctOption}</p>
            <p>${memeImage(q.question)}</p>
          </li>
          <li><strong>Difficulty:</strong> ${q.difficulty}</li>`;
  return questionMail(
    "[The Rizz Quiz] Your question has been approved!",
    "Your question was approved!",
    "#28a745",
    {
      username,
      body: html`
        <p>
          Great news! Your question has been reviewed and approved by an admin.
        </p>
        <h4>Question Details:</h4>
        <ul>
          ${details}
        </ul>
        <p>Thanks for contributing to the community!</p>
        <p style="color: #888;">– The Rizz Quiz Admin</p>
      `
    }
  );
};

export const questionRejected = ({ type, username, q, reason }) => {
  const shown =
    type === "classic"
      ? html`<h4>Question:</h4>
          <p>${q.question}</p>`
      : html`<p><strong>Meme Name:</strong> ${q.correctOption}</p>
          <p>${memeImage(q.question)}</p>`;
  return questionMail(
    "[The Rizz Quiz] Your question was rejected",
    "Your question was rejected",
    "#dc3545",
    {
      username,
      body: html`
        <p>
          We regret to inform you that your submitted question was not approved
          by the admin team.
        </p>
        ${shown} ${reasonBlock(reason)}
        <p>
          If you'd like, you may revise and resubmit the question for review.
        </p>
        <p style="color: #888;">– The Rizz Quiz Admin</p>
      `
    }
  );
};

export const questionDeleted = ({ type, username, q, reason }) => {
  const isClassic = type === "classic";
  const details = isClassic
    ? html`<h4>Question:</h4>
        <p>${q.question}</p>
        <p>
          <strong>Correct Answer:</strong> ${q.options[q.correctOption - 1]}
        </p>`
    : html`<p><strong>Meme Name:</strong> ${q.correctOption}</p>
        <p>${memeImage(q.question)}</p>`;
  return questionMail(
    "[The Rizz Quiz] Your question was deleted",
    isClassic ? "Your question was deleted" : "Your meme question was deleted",
    "#dc3545",
    {
      username,
      body: html`
        <p>
          We regret to inform you that your
          ${isClassic ? "submitted question" : "meme question"} was deleted by
          an admin.
        </p>
        ${details} ${reasonBlock(reason)}
        <p>
          ${
            isClassic
              ? "If you'd like, you may revise and resubmit a new question."
              : "Feel free to improve and submit a new one anytime."
          }
        </p>
        <p style="color: #888;">– The Rizz Quiz Admin</p>
      `
    }
  );
};

export const questionEdited = ({ type, username, q }) => {
  const isClassic = type === "classic";
  const details = isClassic
    ? html`<h4>Updated Question:</h4>
        <ul>
          <li><strong>Question:</strong> ${q.question}</li>
          <li>
            <strong>Correct Option:</strong> ${q.options[q.correctOption - 1]}
          </li>
          <li><strong>Category:</strong> ${q.category}</li>
          <li><strong>Difficulty:</strong> ${q.difficulty}</li>
          <li><strong>Explanation:</strong> ${q.explanation}</li>
        </ul>`
    : html`<ul>
        <li><strong>Meme Name:</strong> ${q.correctOption}</li>
        <li>${memeImage(q.question)}</li>
        <li><strong>Difficulty:</strong> ${q.difficulty}</li>
      </ul>`;
  return questionMail(
    "[The Rizz Quiz] Your question was edited by an admin",
    "Your question was modified",
    "#ffc107",
    {
      username,
      body: html`
        <p>
          An admin has made changes to your submitted
          ${isClassic ? "question" : "meme question"}:
        </p>
        ${details}
        <p>Thanks for contributing to The Rizz Quiz!</p>
      `
    }
  );
};
