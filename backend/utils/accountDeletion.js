import ClassicQuestion from "../models/ClassicQuestion.js";
import DailyAttempt from "../models/DailyAttempt.js";
import { CASE_INSENSITIVE } from "../models/collation.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Friend from "../models/Friend.js";
import JevUsage from "../models/JevUsage.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import Prompt from "../models/Prompt.js";
import QuestionReport from "../models/QuestionReport.js";
import TwentyQMeme from "../models/TwentyQMeme.js";
import User from "../models/User.js";
import { leaveAllLobbies } from "../game/leave.js";
import { audited } from "./audit.js";
import { BUMP } from "./changeStamp.js";
import {
  ensureSuperadminGuard,
  otherSuperadminRemains
} from "./lastSuperadmin.js";
import { LINK_USED } from "./links.js";
import { releasePictures, removeUnshown } from "./pictures.js";
import { closeUserSockets } from "./revoke.js";

const LAST_SUPERADMIN = {
  status: 409,
  body: { message: "The last superadmin cannot be deleted" }
};

// Contributed questions stay in the bank without their author. The waiting slot and the submission
// digest go with the name: they are unique per author, so two authorless ones would collide.
async function anonymiseQuestions(username, session) {
  const authored = { createdBy: username };
  // A classic submission also carries the name at the start of its text.
  await ClassicQuestion.updateMany(
    authored,
    [
      {
        $set: {
          question: {
            $replaceOne: {
              input: "$question",
              find: `[Contributed by ${username}] `,
              replacement: ""
            }
          }
        }
      }
    ],
    { session, updatePipeline: true }
  );
  // The stamp moves on, so a save from an older copy cannot put the name back.
  const nameless = {
    $unset: { createdBy: "", submissionKey: "", submissionSlot: "" },
    $inc: BUMP
  };
  await ClassicQuestion.updateMany(authored, nameless, { session });
  await KnowledgeQuestion.updateMany(authored, nameless, { session });
  await Prompt.updateMany(authored, nameless, { session });
  // A moderator who replaced a picture is named on another player's question.
  await KnowledgeQuestion.updateMany(
    { "rights.confirmedBy": username },
    { $unset: { "rights.confirmedBy": "" }, $inc: BUMP },
    { session }
  );
}

/**
 * Removes or anonymises what is stored under the name of a deleted account, inside the caller's
 * transaction (one operation at a time: a session runs no two at once). Lobby membership is not
 * here: it is left before the transaction, because leaving tells the room and moves the match on.
 */
async function removeAccountData(username, session) {
  const profile = await Profile.findOneAndDelete({ username }, { session });
  // Its picture may have been uploaded first by another account, so it is taken down by path.
  await removeUnshown(profile?.profilePicture, session);
  await Friend.deleteMany(
    { $or: [{ from: username }, { to: username }] },
    { session }
  );
  const report = `reports.${username}`;
  await Profile.updateMany(
    { [report]: { $exists: true } },
    { $unset: { [report]: "" } },
    { session }
  );
  await Lobby.collection.updateMany(
    { "chatMessages.sender": username },
    { $pull: { chatMessages: { sender: username } } },
    { session }
  );
  await JevUsage.deleteMany(
    { user: username },
    { session, collation: CASE_INSENSITIVE }
  );
  // The question keeps its count: the report was made.
  await QuestionReport.deleteMany({ reporter: username }, { session });
  await DailyAttempt.deleteMany({ user: username }, { session });
  await CrowdAnswer.deleteMany({ user: username }, { session });
  await anonymiseQuestions(username, session);
  // A staff member's memes stay in the list without their name.
  await TwentyQMeme.updateMany(
    { createdBy: username },
    { $unset: { createdBy: "" } },
    { session }
  );
  await releasePictures(username, session);
}

/**
 * Deletes the user a delete-account link is bound to, with what is stored under their name; all of
 * it and the audit row commit together. A superadmin is refused, with nothing written, when no
 * other superadmin remains. Returns `{ status, body }` for the failure to send, or the deleted user.
 */
async function deleteUser(req, claims) {
  // The role is read inside the transaction, whose snapshot must already hold the guard document.
  await ensureSuperadminGuard();
  const outcome = await audited(req, async (txn, record) => {
    const owner = await User.findOne(
      { _id: claims.sub, email: claims.email },
      "username role",
      { session: txn }
    ).lean();
    if (!owner) return LINK_USED;
    if (
      owner.role === "superadmin" &&
      !(await otherSuperadminRemains(txn, owner._id))
    )
      return LAST_SUPERADMIN;
    const { deletedCount } = await User.deleteOne(
      { _id: owner._id, email: claims.email },
      { session: txn }
    );
    if (!deletedCount) return LINK_USED;
    await removeAccountData(owner.username, txn);
    await record({
      action: "account_delete",
      actor: owner.username,
      actorRole: owner.role ?? "user",
      target: owner.username
    });
    return owner;
  });
  if (!outcome.status) closeUserSockets(outcome.username);
  return outcome;
}

/**
 * Deletes the account a delete-account link is bound to. The lobbies are left first, outside the
 * transaction, so they stay left whatever follows. A failure there or in a clean-up step keeps the
 * account and its account data (profile, friends, reports, chat lines, question authorship), writes
 * no audit row, and the link can be used again. Returns `{ status, body }` for the failure to send,
 * or null once the account is gone.
 */
export async function deleteAccount(req, claims) {
  const owner = await User.findOne(
    { _id: claims.sub, email: claims.email },
    "username role"
  ).lean();
  if (!owner) return LINK_USED;
  // Refused before anything changes; deleteUser still settles two deletions racing for the last seat.
  if (
    owner.role === "superadmin" &&
    !(await User.exists({ role: "superadmin", _id: { $ne: owner._id } }))
  )
    return LAST_SUPERADMIN;
  await leaveAllLobbies(owner.username);

  const user = await deleteUser(req, claims);
  return user.status ? user : null;
}
