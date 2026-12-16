import { describe, expect, it } from "vitest";
import KnowledgeQuestion from "../models/KnowledgeQuestion.js";
import Picture from "../models/Picture.js";
import { gif, jpeg, png, upload } from "./helpers/pictures.js";
import { createUser } from "./helpers/users.js";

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
