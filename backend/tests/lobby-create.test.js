import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Profile from "../models/Profile.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const routes = [
  { path: "/api/lobby/create", gameType: "solo-classic" },
  { path: "/api/knowledgelobby/create", gameType: "solo-knowledge" }
];

const create = ({ path, gameType }, cookie) =>
  request.post(path).set("Cookie", cookie).send({ gameType });

// A classic lobby needs a category to start on.
const storeCategory = () =>
  ClassicQuestion.create({
    question: "Question?",
    options: ["A", "B", "C", "D"],
    correctOption: 1,
    explanation: "Because.",
    category: "General",
    difficulty: 1,
    approved: true
  });

const newLobbySettings = {
  numQuestions: 10,
  timePerQuestion: 30,
  difficulty: 3,
  publicVisible: true,
  ruleset: "points"
};

it.each([
  { ...routes[0], settings: { categories: ["General"] } },
  { ...routes[1], settings: { community: false } }
])("$path stores the new lobby's default settings", async (route) => {
  await storeCategory();
  const player = await createUser();

  const res = await create(route, player.cookie);

  expect(res.status).toBe(201);
  const stored = await Lobby.collection.findOne({ host: player.username });
  expect(stored.gameSettings).toEqual({
    ...newLobbySettings,
    ...route.settings,
    name: `${player.username}'s Lobby`
  });
});

describe.each(routes)("create on $path", (route) => {
  it("refuses a player under a game ban and stores no lobby", async () => {
    await storeCategory();
    const player = await createUser({ gameBan: true });

    const res = await create(route, player.cookie);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("Player is banned.");
    expect(await Lobby.countDocuments({ host: player.username })).toBe(0);
  });

  it("answers 404 to an account that has no profile and stores no lobby", async () => {
    await storeCategory();
    const player = await createUser();
    await Profile.deleteOne({ username: player.username });

    const res = await create(route, player.cookie);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ message: "Player not found." });
    expect(await Lobby.countDocuments({ host: player.username })).toBe(0);
  });

  it("refuses a member of another player's lobby and stores no second lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    const guest = lobby.players[1];

    const res = await create(route, guest.cookie);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ message: "Player already in a lobby." });
    expect(await Lobby.countDocuments({ host: guest.username })).toBe(0);
  });

  it("seats the host, not ready, under their profile picture", async () => {
    await storeCategory();
    const player = await createUser({
      profile: { profilePicture: "host.png" }
    });

    await create(route, player.cookie);

    const stored = await Lobby.collection.findOne({ host: player.username });
    expect(stored.players).toEqual({
      [player.username]: {
        ready: false,
        profilePicture: "host.png",
        level: 1,
        prestige: 0,
        equipped: {}
      }
    });
  });
});

describe("classic create with several categories", () => {
  it("starts the lobby on General when another category is listed first", async () => {
    await storeCategory();
    await ClassicQuestion.create({
      question: "Another?",
      options: ["A", "B", "C", "D"],
      correctOption: 1,
      explanation: "Because.",
      category: "Anime",
      difficulty: 1,
      approved: true
    });
    const player = await createUser();

    const res = await create(routes[0], player.cookie);

    // "Anime" comes first because the pinned database lists categories in that order.
    expect(res.body.categories[0]).toBe("Anime");
    const stored = await Lobby.collection.findOne({ host: player.username });
    expect(stored.gameSettings.categories).toEqual(["General"]);
  });
});

describe("classic create without a playable category", () => {
  it("answers 400 and stores no lobby", async () => {
    const player = await createUser();

    const res = await create(routes[0], player.cookie);

    expect(res.status).toBe(400);
    expect(res.body.message).toBe("No categories found.");
    expect(await Lobby.countDocuments({ host: player.username })).toBe(0);
  });
});
