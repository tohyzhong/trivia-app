import User from "../models/User.js";
import { mailer } from "./mail.js";
import { mailAttachments } from "./pictures.js";

// Mails the contributor of `question`; true when there is nobody to tell or the mail went out.
const notify = async (user, question, build) =>
  user
    ? mailer.sendMail({
        to: user.email,
        optional: true,
        attachments: await mailAttachments(
          question.question,
          question.takenDown
        ),
        ...build(user.username)
      })
    : true;

const contributorOf = (question) =>
  question.createdBy
    ? User.findOne({ username: question.createdBy }).lean()
    : null;

// Mails the contributor of a stored question and answers 200 with the outcome. The write is
// done, so a failed lookup or mail only turns `mailSent` false.
export const respondModerated = async (res, question, message, build) => {
  let mailSent = false;
  try {
    mailSent = await notify(await contributorOf(question), question, build);
  } catch (error) {
    console.error("Error mailing the contributor of a question:", error);
  }
  res.status(200).json({ message, mailSent });
};
