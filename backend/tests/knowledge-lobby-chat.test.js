import { describe, expect, it } from "vitest";
import Lobby from "../models/Lobby.js";
import { request } from "./helpers/testApp.js";
import { createUser } from "./helpers/users.js";

describe("the chat of a new knowledge lobby", () => {
  it("opens with a game line saying who created it", async () => {
    const host = await createUser();

    const res = await request
      .post("/api/knowledgelobby/create")
      .set("Cookie", host.cookie)
      .send({ gameType: "solo-knowledge", player: host.username });

    expect(res.status).toBe(201);
    const { chatMessages } = await Lobby.collection.findOne({
      lobbyId: res.body.lobbyId
    });
    expect(chatMessages).toMatchObject([
      {
        sender: "System",
        system: true,
        message: `${host.username} has created the lobby.`
      }
    ]);
  });
});
