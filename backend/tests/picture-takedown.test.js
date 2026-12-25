import { afterEach, describe, expect, it, vi } from "vitest";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import AuditLog from "../models/AuditLog.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Lobby from "../models/Lobby.js";
import Picture from "../models/Picture.js";
import { concurrently } from "./helpers/concurrently.js";
import { mail } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import {
  expectAttachedPicture,
  gif,
  jpeg,
  png,
  storedPicture,
  upload
} from "./helpers/pictures.js";
import { RIGHTS } from "./helpers/rights.js";
import { request } from "./helpers/testApp.js";
import { createUser, fixtures } from "./helpers/users.js";
import { removeUnshown } from "../utils/pictures.js";
// Three files that stay different once cropped to a square: black, grey and red.
const BLACK = [png(9, 9), "image/png"];
const GREY = [jpeg(8, 8), "image/jpeg"];
const RED = [gif(8, 8), "image/gif"];
const wear = async (player, [bytes, type]) =>
  (await upload("profile", player, bytes, type)).body.picture;
const isStored = async (path) =>
  Boolean(await Picture.exists({ _id: path.slice(14, -5) }));
describe("a profile picture that a new upload replaces", () => {
  it("is removed", async () => {
    const player = await createUser();
    const old = await wear(player, BLACK);
    const current = await wear(player, GREY);
    expect([await isStored(old), await isStored(current)]).toEqual([
      false,
      true
    ]);
  });
  it("is kept when the new upload is the same picture", async () => {
    const player = await createUser();
    await wear(player, BLACK);

    const current = await wear(player, BLACK);

    expect(await isStored(current)).toBe(true);
  });

  it("is kept until no other profile shows it", async () => {
    const [first, second] = await Promise.all([createUser(), createUser()]);
    const shared = await wear(first, BLACK);
    await wear(second, BLACK);

    await wear(first, GREY);
    expect(await isStored(shared)).toBe(true);

    await wear(second, RED);
    expect(await isStored(shared)).toBe(false);
  });

  it("is kept while a question shows it", async () => {
    const player = await createUser();
    const old = await wear(player, BLACK);
    await KnowledgeQuestion.create({
      question: old,
      correctOption: "Sigma",
      difficulty: 1
    });

    await wear(player, GREY);

    expect(await isStored(old)).toBe(true);
  });
});

const question = (picture, fields) =>
  KnowledgeQuestion.create({
    question: picture,
    correctOption: "Sigma",
    difficulty: 1,
    ...fields
  });
const remove = (verb, { _id }) =>
  request
    .delete(`/api/questions/${verb}-knowledge/${_id}`)
    .set("Cookie", fixtures.admin.cookie)
    .send({});

describe.each([
  ["rejected", "reject", false],
  ["deleted", "delete", true]
])("the picture of a %s question", (_name, verb, approved) => {
  afterEach(() => vi.restoreAllMocks());

  it("is removed, and no other picture with it", async () => {
    const bystander = await storedPicture("bystander");
    const picture = await storedPicture();

    const res = await remove(verb, await question(picture, { approved }));

    expect(res.status).toBe(200);
    expect([await isStored(picture), await isStored(bystander)]).toEqual([
      false,
      true
    ]);
  });

  it("is kept while another question shows it", async () => {
    const picture = await storedPicture();
    await question(picture, { approved: true });

    await remove(verb, await question(picture, { approved }));

    expect(await isStored(picture)).toBe(true);
  });

  it("is kept while a profile shows it", async () => {
    const picture = await storedPicture();
    await createUser({ profile: { profilePicture: picture } });

    await remove(verb, await question(picture, { approved }));

    expect(await isStored(picture)).toBe(true);
  });

  // A removed question stays stored while a running match reads it.
  it("is removed although an already removed question names it", async () => {
    const picture = await storedPicture();
    await question(picture, { approved: true, retired: true });

    await remove(verb, await question(picture, { approved }));

    expect(await isStored(picture)).toBe(false);
  });

  it("stays when the removal cannot be recorded", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const picture = await storedPicture();
    const stored = await question(picture, { approved });
    vi.spyOn(AuditLog, "create").mockRejectedValueOnce(new Error("db down"));

    const res = await remove(verb, stored);

    expect(res.status).toBe(500);
    expect(await isStored(picture)).toBe(true);
  });
});

// A running match reads the questions it drew, one a round, so it needs their pictures to its end.
describe.each([
  ["rejected", "reject", false],
  ["deleted", "delete", true]
])(
  "the picture of a %s question a running match holds",
  (_name, verb, approved) => {
    // A contributed question that a running match shows in its second round.
    async function held() {
      const author = await createUser();
      const picture = await storedPicture(undefined, {
        uploader: author.username
      });
      const lobby = await createLobby({ type: "versus-knowledge" });
      await lobby.start();
      const _id = (await lobby.document()).gameState.questionIds[1];
      await KnowledgeQuestion.updateOne(
        { _id },
        { question: picture, approved, createdBy: author.username }
      );
      return { author, picture, lobby, _id };
    }

    it("stays until no match holds it, and goes with the question", async () => {
      const { author, picture, lobby, _id } = await held();

      const res = await remove(verb, { _id });
      await purgeRetiredQuestions();

      expect(res.status).toBe(200);
      expect(await isStored(picture)).toBe(true);
      expectAttachedPicture(mail.to(author.email).at(-1));

      await Lobby.deleteOne({ lobbyId: lobby.lobbyId });
      await purgeRetiredQuestions();

      expect([
        await isStored(picture),
        await KnowledgeQuestion.exists({ _id })
      ]).toEqual([false, null]);
    });

    // The match can end between the removal's write and its look at whether one still runs.
    it("goes at once when the match ends during the removal", async () => {
      const { author, picture, lobby, _id } = await held();
      const exists = Lobby.exists.bind(Lobby);
      vi.spyOn(Lobby, "exists").mockImplementationOnce(async (filter) => {
        await Lobby.deleteOne({ lobbyId: lobby.lobbyId });
        return exists(filter);
      });

      const res = await remove(verb, { _id });
      vi.restoreAllMocks();

      expect(res.status).toBe(200);
      expectAttachedPicture(mail.to(author.email).at(-1));
      expect([
        await isStored(picture),
        await KnowledgeQuestion.exists({ _id })
      ]).toEqual([false, null]);
    });

    it("stays when something else stops showing it meanwhile", async () => {
      const { author, picture, _id } = await held();
      await remove(verb, { _id });

      await remove("delete", await question(picture, { approved: true }));
      await upload("question", author, png(4, 4));

      expect(await isStored(picture)).toBe(true);
    });
  }
);

// A classic question shows its text, whatever that text spells, so it holds no picture.
describe("a classic question whose text is a picture's path", () => {
  const classic = (text, approved) =>
    ClassicQuestion.create({
      question: text,
      options: ["One", "Two", "Three", "Four"],
      correctOption: 1,
      explanation: "Because.",
      difficulty: 1,
      category: "Community",
      approved
    });
  const asAdmin = (method, path) =>
    request[method](`/api/questions/${path}`).set(
      "Cookie",
      fixtures.admin.cookie
    );

  it.each([
    ["rejected", "delete", "reject", false],
    ["deleted", "delete", "delete", true]
  ])("takes nothing down when %s", async (_name, method, verb, approved) => {
    const picture = await storedPicture();
    const { _id } = await classic(picture, approved);

    const res = await asAdmin(method, `${verb}-classic/${_id}`).send({});

    expect(res.status).toBe(200);
    expect(await isStored(picture)).toBe(true);
  });

  it("takes nothing down when its text is edited", async () => {
    const picture = await storedPicture();
    const { _id } = await classic(picture, true);

    const res = await asAdmin("put", `update-classic/${_id}`).send({
      question: "Which one comes first?",
      options: ["One", "Two", "Three", "Four"],
      correctOption: 1,
      explanation: "Because.",
      difficulty: 1,
      category: "Community"
    });

    expect(res.status).toBe(200);
    expect(await isStored(picture)).toBe(true);
  });
});

describe("the question pictures a player uploaded and never used", () => {
  // Distinct sizes, so every upload is a distinct picture.
  const contribute = async (player, size) =>
    (await upload("question", player, png(size, size))).body.picture;

  it("can still be submitted after a refused upload", async () => {
    const player = await createUser();
    const waiting = await contribute(player, 2);

    const refused = await upload("question", player, Buffer.from("x"));
    const submitted = await request
      .post("/api/questions/requestknowledge")
      .set("Cookie", player.cookie)
      .send({
        question: waiting,
        answer: "Sigma",
        difficulty: 2,
        rights: RIGHTS
      });

    expect([refused.status, submitted.status]).toEqual([415, 201]);
    expect(await isStored(waiting)).toBe(true);
  });

  it("are removed by their next upload, never a used one or another player's", async () => {
    const [player, other] = await Promise.all([createUser(), createUser()]);
    const submitted = await contribute(player, 2);
    await question(submitted, { approved: false });
    // Small and square, so both routes rebuild it into the same bytes.
    const worn = await contribute(player, 256);
    await wear(player, [png(256, 256), "image/png"]);
    const theirs = await contribute(other, 3);
    const unused = await contribute(player, 4);

    const latest = await contribute(player, 5);

    const paths = [submitted, worn, theirs, unused, latest];
    expect(await Promise.all(paths.map(isStored))).toEqual([
      true,
      true,
      true,
      false,
      true
    ]);
  });
});

describe("the picture an edit replaces", () => {
  it("is removed", async () => {
    const old = await storedPicture();
    const picture = await storedPicture("another picture");
    const { _id } = await question(old, { approved: true });

    const res = await request
      .put(`/api/questions/update-knowledge/${_id}`)
      .set("Cookie", fixtures.admin.cookie)
      .send({
        question: picture,
        correctOption: "Sigma",
        difficulty: 1,
        rights: RIGHTS
      });

    expect(res.status).toBe(200);
    expect([await isStored(old), await isStored(picture)]).toEqual([
      false,
      true
    ]);
  });
});

describe("a picture two questions show", () => {
  // Each removal reads the other question as it was, so without a shared write both keep it.
  it("is removed when both are removed at once", async () => {
    const picture = await storedPicture();
    const both = [
      await question(picture, { approved: true }),
      await question(picture, { approved: true })
    ];

    const answers = await concurrently(2, (i) => remove("delete", both[i]));

    expect(answers.map((res) => res.status)).toEqual([200, 200]);
    expect(await isStored(picture)).toBe(false);
    expect(await AuditLog.countDocuments({})).toBe(2);
  });
});

// A picture the open round of a match shows is not taken down: it is marked for the purge,
// which takes it once the match no longer shows it.
describe("the picture the open round of a match shows", () => {
  async function onScreen() {
    const author = await createUser();
    const lobby = await createLobby({ type: "versus-knowledge" });
    await lobby.start();
    const picture = await storedPicture("on screen", {
      uploader: author.username
    });
    await Lobby.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question.question": picture } }
    );
    return { author, picture };
  }

  it("is marked for the purge, and no other picture with it", async () => {
    const bystander = await storedPicture("bystander");
    const { picture } = await onScreen();

    expect(await removeUnshown(picture)).toBeNull();

    const [marked, other] = await Promise.all([
      Picture.findById(picture.slice(14, -5)).lean(),
      Picture.findById(bystander.slice(14, -5)).lean()
    ]);
    expect(marked.removalDue).toBe(true);
    expect(other.removalDue).toBeUndefined();
  });

  it("is kept when its uploader's next upload cleans up", async () => {
    const { author, picture } = await onScreen();

    await upload("question", author, png(4, 4));

    expect(await isStored(picture)).toBe(true);
  });
});
