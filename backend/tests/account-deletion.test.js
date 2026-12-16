import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Friend from "../models/Friend.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import { signLink } from "../utils/links.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const linkFor = ({ id, email }) =>
  signLink("delete-account", { sub: id, email }, "1h");

const deleteAccount = (user, token = linkFor(user)) =>
  request
    .post("/api/settings/verify-action")
    .send({ action: "delete-account", token });

const submit = async (route, user, body) => {
  const res = await request
    .post(`/api/questions/${route}`)
    .set("Cookie", user.cookie)
    .send({ difficulty: 1, ...body });
  expect(res.status).toBe(201);
};

const submitClassic = (user, question) =>
  submit("request", user, {
    question,
    options: ["One", "Two", "Three", "Four"],
    correctOption: 1,
    explanation: "Because.",
    category: "Community"
  });

const submitKnowledge = (user, answer) =>
  submit("requestknowledge", user, {
    question: `https://example.test/${answer}.png`,
    answer
  });

// Friend rows both ways, an open report on `stays` and a chat line, all under the leaver's name.
async function leaveTraces() {
  const leaver = await createUser();
  const stays = await createUser({
    profile: { reports: { someone: ["Cheating"] } }
  });
  await Profile.updateOne(
    { username: stays.username },
    { $set: { [`reports.${leaver.username}`]: ["Spam"] } }
  );
  await Friend.create([
    { from: leaver.username, to: stays.username },
    { from: stays.username, to: leaver.username },
    { from: stays.username, to: "someone" }
  ]);
  await Lobby.create({
    lobbyId: "left-earlier",
    host: stays.username,
    gameType: "solo-classic",
    players: { [stays.username]: {} },
    joinRequests: { [leaver.username]: { profilePicture: "" } },
    chatMessages: [
      { sender: leaver.username, message: "bye" },
      { sender: stays.username, message: "see you" }
    ]
  });
  return { leaver, stays };
}

const reportsOn = async ({ username }) =>
  (await Profile.findOne({ username }).lean()).reports;
const chatSenders = async () =>
  (await Lobby.findOne({ lobbyId: "left-earlier" }).lean()).chatMessages.map(
    (line) => line.sender
  );

afterEach(() => vi.restoreAllMocks());

describe("a deleted account", () => {
  it("leaves no friend row, open report or chat line under its name", async () => {
    const { leaver, stays } = await leaveTraces();

    expect((await deleteAccount(leaver)).status).toBe(200);

    expect(await reportsOn(stays)).toEqual({ someone: ["Cheating"] });
    expect(await Friend.find({}, "-_id from to").lean()).toEqual([
      { from: stays.username, to: "someone" }
    ]);
    expect(await chatSenders()).toEqual([stays.username]);
    const lobby = await Lobby.findOne({ lobbyId: "left-earlier" }).lean();
    expect(lobby.joinRequests).toEqual({});
    expect(await Profile.exists({ username: leaver.username })).toBeNull();
    expect(await AuditLog.find({}, "-_id action target").lean()).toEqual([
      { action: "account_delete", target: leaver.username }
    ]);
  });

  it("keeps the account and its account data when the last clean-up step fails", async () => {
    const { leaver, stays } = await leaveTraces();
    await submitClassic(leaver, "Which one comes first?");
    await submitKnowledge(leaver, "alpha");
    const token = linkFor(leaver);
    // The knowledge questions are cleaned last: that write runs too, then the step fails.
    const write = KnowledgeQuestion.updateMany.bind(KnowledgeQuestion);
    vi.spyOn(KnowledgeQuestion, "updateMany").mockImplementationOnce(
      async (...args) => {
        await write(...args);
        throw new Error("db down");
      }
    );

    expect((await deleteAccount(leaver, token)).status).toBe(500);

    expect(await User.exists({ _id: leaver.id })).not.toBeNull();
    expect(await Profile.exists({ username: leaver.username })).not.toBeNull();
    expect(await Friend.countDocuments()).toBe(3);
    expect(await reportsOn(stays)).toEqual({
      someone: ["Cheating"],
      [leaver.username]: ["Spam"]
    });
    expect(await chatSenders()).toEqual([leaver.username, stays.username]);
    const classic = await ClassicQuestion.findOne().lean();
    expect(classic).toMatchObject({
      question: `[Contributed by ${leaver.username}] Which one comes first?`,
      createdBy: leaver.username,
      submissionSlot: expect.any(Number)
    });
    expect(await KnowledgeQuestion.findOne().lean()).toMatchObject({
      createdBy: leaver.username,
      submissionSlot: expect.any(Number)
    });
    expect(await AuditLog.countDocuments()).toBe(0);

    expect((await deleteAccount(leaver, token)).status).toBe(200);
    expect(await User.exists({ _id: leaver.id })).toBeNull();
  });

  it("keeps its contributed questions without its name", async () => {
    const [first, second, other] = await Promise.all([
      createUser(),
      createUser(),
      createUser()
    ]);
    await submitClassic(first, "Which one comes first?");
    await submitKnowledge(first, "alpha");
    // The same waiting slot as the first account's, in the same bank.
    await submitKnowledge(second, "beta");
    await submitKnowledge(other, "gamma");

    expect((await deleteAccount(first)).status).toBe(200);
    expect((await deleteAccount(second)).status).toBe(200);

    const classic = await ClassicQuestion.findOne().lean();
    expect(classic.question).toBe("Which one comes first?");
    expect(classic).not.toHaveProperty("createdBy");

    const knowledge = await KnowledgeQuestion.find()
      .sort({ correctOption: 1 })
      .lean();
    expect(knowledge.map((q) => [q.correctOption, q.createdBy])).toEqual([
      ["alpha", undefined],
      ["beta", undefined],
      ["gamma", other.username]
    ]);
    expect(await User.countDocuments({ _id: other.id })).toBe(1);
  });
});

describe("the profiles of other players", () => {
  it("are left unwritten when they never reported the deleted account", async () => {
    const { leaver } = await leaveTraces();
    const bystander = await createUser();
    const writtenAt = async () =>
      (await Profile.findById(bystander.profile._id).lean()).updatedAt;
    const before = await writtenAt();

    expect((await deleteAccount(leaver)).status).toBe(200);

    expect(await writtenAt()).toEqual(before);
  });
});
