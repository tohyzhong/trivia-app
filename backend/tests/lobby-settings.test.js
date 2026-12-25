import { beforeEach, describe, expect, it } from "vitest";
import ClassicQuestion from "../models/ClassicQuestion.js";
import Lobby from "../models/Lobby.js";
import { socketFake } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

const classic = {
  label: "classic",
  path: "/api/lobby",
  gameType: "solo-classic",
  settings: {
    name: "Test lobby",
    numQuestions: 5,
    timePerQuestion: 20,
    difficulty: 2,
    categories: ["General"],
    publicVisible: true
  }
};
const knowledge = {
  label: "knowledge",
  path: "/api/knowledgelobby",
  gameType: "solo-knowledge",
  settings: {
    name: "Test lobby",
    numQuestions: 5,
    timePerQuestion: 20,
    difficulty: 2,
    community: true,
    publicVisible: true
  }
};

beforeEach(async () => {
  await ClassicQuestion.create({
    question: "Question?",
    options: ["A", "B", "C", "D"],
    correctOption: 1,
    explanation: "Because.",
    category: "General",
    difficulty: 1,
    approved: true
  });
});

const saveSettings = (route, lobbyId, cookie, gameSettings) =>
  request
    .post(`${route.path}/updateSettings/${lobbyId}`)
    .set("Cookie", cookie)
    .send({ gameSettings });

async function openLobby(route) {
  const host = await createUser();
  const created = await request
    .post(`${route.path}/create`)
    .set("Cookie", host.cookie)
    .send({ gameType: route.gameType });
  const { lobbyId } = created.body;
  const stored = async () =>
    (await Lobby.collection.findOne({ lobbyId })).gameSettings;
  return { host, lobbyId, stored, before: await stored() };
}

describe.each([classic, knowledge])(
  "$label settings that are accepted",
  (route) => {
    it("stores and announces valid settings", async () => {
      const { host, lobbyId, stored } = await openLobby(route);

      const res = await saveSettings(
        route,
        lobbyId,
        host.cookie,
        route.settings
      );

      expect(res.status).toBe(200);
      expect(await stored()).toEqual({ ...route.settings, ruleset: "points" });
      expect(socketFake.emitted).toContainEqual({
        room: lobbyId,
        event: "updateSettings",
        payload: { gameSettings: { ...route.settings, ruleset: "points" } }
      });
      const chat = socketFake.emitted.findLast(
        (frame) => frame.event === "updateChat" && frame.room === lobbyId
      );
      expect(chat?.payload.chatMessages.at(-1).message).toBe(
        `${host.username} has updated the game settings.`
      );
    });

    it.each([
      ["numQuestions", 3],
      ["numQuestions", 50],
      ["timePerQuestion", 5],
      ["timePerQuestion", 60],
      ["difficulty", 1],
      ["difficulty", 5]
    ])("accepts the boundary %s = %j", async (field, value) => {
      const { host, lobbyId, stored } = await openLobby(route);

      const res = await saveSettings(route, lobbyId, host.cookie, {
        ...route.settings,
        [field]: value
      });

      expect(res.status).toBe(200);
      expect((await stored())[field]).toBe(value);
    });
  }
);

describe.each([classic, knowledge])(
  "$label settings that are rejected",
  (route) => {
    it.each([
      ["timePerQuestion", "abc"],
      ["timePerQuestion", null],
      ["timePerQuestion", 4],
      ["timePerQuestion", 61],
      ["timePerQuestion", 10.5],
      ["numQuestions", 2],
      ["numQuestions", 51],
      ["numQuestions", "10"],
      ["difficulty", 0],
      ["difficulty", 6],
      ["publicVisible", "yes"],
      ["name", "abcd"],
      ["name", "x".repeat(31)],
      ["name", { $ne: "" }]
    ])(
      "rejects %s = %j and leaves the lobby unchanged",
      async (field, value) => {
        const { host, lobbyId, stored, before } = await openLobby(route);

        const res = await saveSettings(route, lobbyId, host.cookie, {
          ...route.settings,
          [field]: value
        });

        expect(res.status).toBe(400);
        expect(await stored()).toEqual(before);
      }
    );

    it("rejects a field it does not know and leaves the lobby unchanged", async () => {
      const { host, lobbyId, stored, before } = await openLobby(route);

      const res = await saveSettings(route, lobbyId, host.cookie, {
        ...route.settings,
        isRanked: true
      });

      expect(res.status).toBe(400);
      expect(await stored()).toEqual(before);
    });

    it("rejects a missing field", async () => {
      const { host, lobbyId } = await openLobby(route);
      const incomplete = { ...route.settings };
      delete incomplete.timePerQuestion;

      const res = await saveSettings(route, lobbyId, host.cookie, incomplete);

      expect(res.status).toBe(400);
    });
  }
);

describe.each([classic, knowledge])("$label settings access", (route) => {
  it("refuses a lobby that does not exist or is not the caller's", async () => {
    const { lobbyId } = await openLobby(route);
    const stranger = await createUser();

    const missing = await saveSettings(
      route,
      "no-such-lobby",
      stranger.cookie,
      route.settings
    );
    const notHost = await saveSettings(
      route,
      lobbyId,
      stranger.cookie,
      route.settings
    );

    expect([missing.status, notHost.status]).toEqual([404, 404]);
  });

  it("refuses to change the settings of a game in progress", async () => {
    const lobby = await createLobby({ type: route.gameType, members: 1 });
    await lobby.start();
    const before = (await lobby.document()).gameSettings;

    const res = await saveSettings(
      route,
      lobby.lobbyId,
      lobby.host.cookie,
      route.settings
    );

    expect(res.status).toBe(409);
    expect((await lobby.document()).gameSettings).toEqual(before);
  });
});

describe("settings of the other format", () => {
  it.each([
    [classic, knowledge],
    [knowledge, classic]
  ])(
    "are refused on a $label lobby, which keeps its own",
    async (own, other) => {
      const { host, lobbyId, stored, before } = await openLobby(own);

      const res = await saveSettings(
        other,
        lobbyId,
        host.cookie,
        other.settings
      );

      expect(res.status).toBe(400);
      expect(res.body.message).toBe("These settings do not fit this lobby.");
      expect(await stored()).toEqual(before);
    }
  );
});

describe("classic categories", () => {
  it.each([
    ["none", []],
    ["a mix with Community", ["Community", "General"]],
    ["an unknown name", ["Nonexistent"]],
    ["a bare string", "General"]
  ])(
    "rejects %s and leaves the lobby unchanged",
    async (_label, categories) => {
      const { host, lobbyId, stored, before } = await openLobby(classic);

      const res = await saveSettings(classic, lobbyId, host.cookie, {
        ...classic.settings,
        categories
      });

      expect(res.status).toBe(400);
      expect(await stored()).toEqual(before);
    }
  );

  it("accepts Community alone", async () => {
    const { host, lobbyId, stored } = await openLobby(classic);

    const res = await saveSettings(classic, lobbyId, host.cookie, {
      ...classic.settings,
      categories: ["Community"]
    });

    expect(res.status).toBe(200);
    expect((await stored()).categories).toEqual(["Community"]);
  });
});

describe("knowledge community flag", () => {
  it("rejects a value that is not a boolean", async () => {
    const { host, lobbyId, stored, before } = await openLobby(knowledge);

    const res = await saveSettings(knowledge, lobbyId, host.cookie, {
      ...knowledge.settings,
      community: "yes"
    });

    expect(res.status).toBe(400);
    expect(await stored()).toEqual(before);
  });
});
