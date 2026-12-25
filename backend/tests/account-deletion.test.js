import mongoose from "mongoose";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import CrowdAnswer from "../models/CrowdAnswer.js";
import Friend from "../models/Friend.js";
import JevUsage from "../models/JevUsage.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Picture from "../models/Picture.js";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import Prompt from "../models/Prompt.js";
import QuestionReport from "../models/QuestionReport.js";
import User from "../models/User.js";
import { signLink } from "../utils/links.js";
import { jpeg, png, storedPicture, upload } from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const linkFor = ({ id, email }) =>
  signLink("delete-account", { sub: id, email }, "1h");

const reportQuestion = (user) =>
  QuestionReport.create({
    questionId: new mongoose.Types.ObjectId(),
    reporter: user.username,
    reason: "Unclear"
  });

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

const submitKnowledge = async (user, answer) =>
  submit("requestknowledge", user, {
    question: await storedPicture(answer),
    answer,
    rights: RIGHTS
  });

// Friend rows both ways, an open report on `stays`, a chat line and a prompt answer, all under the
// leaver's name.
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
  await reportQuestion(leaver);
  await reportQuestion(stays);
  const prompt = new mongoose.Types.ObjectId();
  await CrowdAnswer.create(
    [leaver, stays].map(({ username: user }) => ({
      prompt,
      user,
      at: new Date()
    }))
  );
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
  it("leaves no friend row, open report, chat line or prompt answer under its name", async () => {
    const { leaver, stays } = await leaveTraces();

    expect((await deleteAccount(leaver)).status).toBe(200);

    expect(await reportsOn(stays)).toEqual({ someone: ["Cheating"] });
    expect(await Friend.find({}, "-_id from to").lean()).toEqual([
      { from: stays.username, to: "someone" }
    ]);
    expect(await chatSenders()).toEqual([stays.username]);
    expect(await QuestionReport.distinct("reporter")).toEqual([stays.username]);
    expect(await CrowdAnswer.distinct("user")).toEqual([stays.username]);
    const lobby = await Lobby.findOne({ lobbyId: "left-earlier" }).lean();
    expect(lobby.joinRequests).toEqual({});
    expect(await Profile.exists({ username: leaver.username })).toBeNull();
    expect(await AuditLog.find({}, "-_id action target").lean()).toEqual([
      { action: "account_delete", target: leaver.username }
    ]);
  });

  it("leaves no count of judge calls under its name", async () => {
    const leaver = await createUser();
    const day = "2026-12-19";
    await JevUsage.create([
      { day, user: leaver.username, calls: 3 },
      { day: "2026-12-18", user: leaver.username.toUpperCase(), calls: 1 },
      { day, user: "someone", calls: 2 },
      { day, user: null, calls: 5 }
    ]);

    expect((await deleteAccount(leaver)).status).toBe(200);

    const left = await JevUsage.find({}, "-_id user calls")
      .sort("calls")
      .lean();
    expect(left).toEqual([
      { user: "someone", calls: 2 },
      { user: null, calls: 5 }
    ]);
  });

  it("keeps the account and its account data when the last clean-up step fails", async () => {
    const { leaver, stays } = await leaveTraces();
    await submitClassic(leaver, "Which one comes first?");
    await submitKnowledge(leaver, "alpha");
    // The leaver's question shows their upload, so releasing it only takes their name off.
    const hash = "a".repeat(64);
    await Picture.create({
      _id: hash,
      bytes: Buffer.from("x"),
      width: 1,
      height: 1,
      kind: "question",
      uploader: leaver.username
    });
    await KnowledgeQuestion.updateOne(
      { createdBy: leaver.username },
      { question: `/api/pictures/${hash}.webp` }
    );
    const token = linkFor(leaver);
    // Pictures are released last: that write runs too, then the step fails.
    const write = Picture.updateMany.bind(Picture);
    vi.spyOn(Picture, "updateMany").mockImplementationOnce(async (...args) => {
      await write(...args);
      throw new Error("db down");
    });

    expect((await deleteAccount(leaver, token)).status).toBe(500);

    expect(await User.exists({ _id: leaver.id })).not.toBeNull();
    expect(await Profile.exists({ username: leaver.username })).not.toBeNull();
    expect(await Friend.countDocuments()).toBe(3);
    expect(await QuestionReport.countDocuments()).toBe(2);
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
    expect((await Picture.findById(hash)).uploader).toBe(leaver.username);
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
    // The stamp moved on, so a save from before cannot put the name back.
    expect(classic.__v).toBe(1);

    const knowledge = await KnowledgeQuestion.find()
      .sort({ correctOption: 1 })
      .lean();
    expect(knowledge.map((q) => [q.correctOption, q.createdBy])).toEqual([
      ["alpha", undefined],
      ["beta", undefined],
      ["gamma", other.username]
    ]);
    // The claim on a picture stays, without the name of who made it.
    expect(
      knowledge.map((q) => [q.rights.confirmedBy, q.rights.source])
    ).toEqual([
      [undefined, RIGHTS.source],
      [undefined, RIGHTS.source],
      [other.username, RIGHTS.source]
    ]);
    expect(await User.countDocuments({ _id: other.id })).toBe(1);
  });

  it("is not named as confirming the picture of another player's question", async () => {
    const [leaver, author] = await Promise.all([createUser(), createUser()]);
    await submitKnowledge(author, "delta");
    // As after the leaver, a moderator then, replaced the picture.
    await KnowledgeQuestion.updateOne(
      {},
      { $set: { "rights.confirmedBy": leaver.username } }
    );

    expect((await deleteAccount(leaver)).status).toBe(200);

    const stored = await KnowledgeQuestion.findOne().lean();
    expect(stored.createdBy).toBe(author.username);
    expect(stored.rights).not.toHaveProperty("confirmedBy");
    expect(stored.rights.source).toBe(RIGHTS.source);
    expect(stored.rights.at).toBeInstanceOf(Date);
  });
});

describe("a prompt the deleted account wrote", () => {
  it("stays without its name", async () => {
    const leaver = await createUser();
    await Prompt.create({
      question: "Name a meme with a cat",
      answers: ["Maru", "Nyan", "Tard"].map((name) => ({
        name,
        tier: "common"
      })),
      createdBy: leaver.username
    });

    expect((await deleteAccount(leaver)).status).toBe(200);

    const prompt = await Prompt.findOne().lean();
    expect(prompt.answers).toHaveLength(3);
    expect(prompt).not.toHaveProperty("createdBy");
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

describe("the pictures of a deleted account", () => {
  it("removes the unused ones and keeps the used ones without the name", async () => {
    const leaver = await createUser();
    const by = { uploader: leaver.username };
    const unused = await storedPicture("unused", by);
    const shared = await storedPicture("shared", by);
    const inQuestion = await storedPicture("question", by);
    await storedPicture("someone else's", { uploader: "someone" });
    await createUser({ profile: { profilePicture: shared } });
    await KnowledgeQuestion.create({
      question: inQuestion,
      correctOption: "Mike",
      difficulty: 1,
      approved: true,
      createdBy: leaver.username
    });
    await Profile.updateOne(
      { username: leaver.username },
      { $set: { profilePicture: unused } }
    );

    const res = await deleteAccount(leaver);

    expect(res.status).toBe(200);
    const left = await Picture.find({}).lean();
    expect(
      left.map(({ _id, uploader }) => [
        `/api/pictures/${_id}.webp`,
        uploader ?? null
      ])
    ).toEqual(
      expect.arrayContaining([
        [shared, null],
        [inQuestion, null]
      ])
    );
    expect(left).toHaveLength(3);
    expect(left.filter((p) => p.uploader === "someone")).toHaveLength(1);
  });
});

// The first account to upload a file is the only uploader it records, so a later wearer is found
// through its profile.
describe("the profile picture of a deleted account that another account uploaded first", () => {
  const wear = async (player, bytes) =>
    (await upload("profile", player, bytes)).body.picture;
  const shared = async () => {
    const [first, leaver] = await Promise.all([createUser(), createUser()]);
    const picture = await wear(first, png(9, 9));
    await wear(leaver, png(9, 9));
    return { first, leaver, hash: picture.slice(14, -5) };
  };

  it("is removed when nobody else shows it", async () => {
    const { first, leaver, hash } = await shared();
    await upload("profile", first, jpeg(8, 8), "image/jpeg");

    expect((await deleteAccount(leaver)).status).toBe(200);

    expect(await Picture.exists({ _id: hash })).toBeNull();
  });

  it("is kept while the first uploader still shows it", async () => {
    const { leaver, hash } = await shared();

    expect((await deleteAccount(leaver)).status).toBe(200);

    expect(await Picture.exists({ _id: hash })).not.toBeNull();
  });
});

describe("an account left without its profile by a sign-up cut short", () => {
  it("can still be deleted", async () => {
    const leaver = await createUser();
    await Profile.deleteOne({ username: leaver.username });

    const res = await deleteAccount(leaver);

    expect(res.status).toBe(200);
    expect(await User.exists({ _id: leaver.id })).toBeNull();
  });
});
