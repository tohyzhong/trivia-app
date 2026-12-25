import { describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import User from "../models/User.js";
import {
  applyLink,
  moderate,
  ownPassword,
  settings
} from "./helpers/accountRequests.js";
import { mail, tokenFromMail } from "./helpers/fakes.js";
import { createLobby } from "./helpers/lobbyBuilder.js";
import { use } from "./helpers/powerups.js";
import { request } from "./helpers/testApp.js";
import {
  cookieFor,
  createUser,
  DEFAULT_PASSWORD,
  loginAs
} from "./helpers/users.js";

describe("a deleted account leaves its lobbies", () => {
  const deleteAccount = (user) =>
    applyLink(user, "delete-account", {}, "delete-account");

  it("hands the lobby on, so a new account of the same name has no access to it", async () => {
    const lobby = await createLobby({ members: 3 });
    const [host, guest] = lobby.players;
    const user = await User.findOne({ username: host.username });

    const deleted = await deleteAccount({
      ...host,
      email: user.email
    });
    expect(deleted.status).toBe(200);
    const stored = await lobby.document();
    expect(stored.players[host.username]).toBeUndefined();
    expect(stored.host).not.toBe(host.username);
    expect(stored.gameState.playerStates[host.username]).toBeUndefined();

    const signup = await request.post("/api/auth/register").send({
      email: "heir@example.test",
      username: host.username,
      password: DEFAULT_PASSWORD
    });
    expect(signup.status).toBe(201);
    await User.updateOne({ username: host.username }, { verified: true });
    const heir = await loginAs(request, { username: host.username });
    const before = await lobby.document();
    const start = await request
      .post(`/api/lobby/startlobby/${lobby.lobbyId}`)
      .set("Cookie", heir);
    const settingsWrite = await request
      .post(`/api/lobby/updateSettings/${lobby.lobbyId}`)
      .set("Cookie", heir)
      .send({
        gameSettings: { ...before.gameSettings, name: "Taken over" }
      });
    expect([403, 404]).toContain(start.status);
    expect([403, 404]).toContain(settingsWrite.status);
    const after = await lobby.document();
    expect(after.players[host.username]).toBeUndefined();
    expect(after.host).toBe(before.host);
    expect(after.gameSettings.name).toBe(before.gameSettings.name);
    expect(after.gameState.phase).toBe(before.gameState.phase);
    expect(guest.username in after.players).toBe(true);
  });

  it("closes a lobby the account was alone in", async () => {
    const lobby = await createLobby({ members: 1 });
    const user = await User.findOne({ username: lobby.host.username });

    const deleted = await applyLink(
      { ...lobby.host, email: user.email },
      "delete-account",
      {},
      "delete-account"
    );

    expect(deleted.status).toBe(200);
    expect(await Lobby.countDocuments({ lobbyId: lobby.lobbyId })).toBe(0);
  });

  it("marks the account absent in a match that has started and pays it nothing", async () => {
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [leaving, staying] = lobby.players;
    const user = await User.findOne({ username: leaving.username });

    const deleted = await applyLink(
      { ...leaving, email: user.email },
      "delete-account",
      {},
      "delete-account"
    );

    expect(deleted.status).toBe(200);
    const stored = await lobby.document();
    expect(stored.players[leaving.username]).toBeUndefined();
    expect(stored.gameState.playerStates[leaving.username].absent).toBe(true);
    // Settlement pays the roster by name: a name left on it would pay whoever registers it next.
    expect(stored.gameState.roster).toEqual([staying.username]);
    expect(stored.players[staying.username]).toBeDefined();
  });

  it("drops the account's row from the result of a finished match", async () => {
    const lobby = await createLobby({ members: 2 });
    const [leaving, staying] = lobby.players;
    const row = { score: 0, rounds: ["none"] };
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      {
        $set: {
          "gameState.lastMatch": {
            [leaving.username]: row,
            [staying.username]: row
          }
        }
      }
    );
    const user = await User.findOne({ username: leaving.username });

    const deleted = await applyLink(
      { ...leaving, email: user.email },
      "delete-account",
      {},
      "delete-account"
    );

    // A new account of the same name must not be shown the old one's result.
    expect(deleted.status).toBe(200);
    expect((await lobby.document()).gameState.lastMatch).toEqual({
      [staying.username]: row
    });
  });

  it("drops the account's pending join requests", async () => {
    const lobby = await createLobby({ members: 1 });
    const asker = await createUser();
    await request
      .post(`/api/lobby/requestjoin/${lobby.lobbyId}`)
      .set("Cookie", asker.cookie)
      .send({ player: asker.username });
    expect((await lobby.document()).joinRequests[asker.username]).toBeDefined();

    const deleted = await applyLink(
      asker,
      "delete-account",
      {},
      "delete-account"
    );

    expect(deleted.status).toBe(200);
    expect((await lobby.document()).joinRequests?.[asker.username]).toBe(
      undefined
    );
  });
});

describe("a game ban takes the player out of their lobbies", () => {
  it("lets the others play on while the banned player is refused with a fresh session", async () => {
    const lobby = await createLobby({ members: 3 });
    await lobby.start();
    const [host, banned, staying] = lobby.players;

    expect((await moderate("ban", banned.username)).status).toBe(200);
    const fresh = {
      ...banned,
      cookie: await loginAs(request, { username: banned.username })
    };

    const answer = await lobby.submit(fresh, await lobby.correctOption());
    const powerup = await use(lobby, fresh, "Double Points");
    expect([answer.status, powerup.status]).toEqual([404, 404]);

    const stored = await lobby.document();
    expect(Object.keys(stored.players).sort()).toEqual(
      [host.username, staying.username].sort()
    );
    expect(stored.gameState.roster).not.toContain(banned.username);
    const ok = await lobby.submit(staying, await lobby.correctOption());
    expect(ok.status).toBe(200);
  });

  it("hands the lobby on when the banned player hosts it", async () => {
    const lobby = await createLobby({ members: 2 });

    expect((await moderate("ban", lobby.host.username)).status).toBe(200);

    const stored = await lobby.document();
    expect(stored.host).toBe(lobby.players[1].username);
    expect(stored.players[lobby.host.username]).toBeUndefined();
  });

  it("leaves a chat banned player where they are", async () => {
    const lobby = await createLobby({ members: 2 });

    expect((await moderate("chatban", lobby.players[1].username)).status).toBe(
      200
    );

    expect(
      (await lobby.document()).players[lobby.players[1].username]
    ).toBeDefined();
  });
});

describe("deleting an account when leaving its lobbies fails", () => {
  it("answers 500 once, deletes nothing, and the link works on a retry", async () => {
    const lobby = await createLobby({ members: 2 });
    const { username } = lobby.players[1];
    const { email } = await User.findOne({ username });
    const asked = await settings(
      "delete-account",
      { ...lobby.players[1], username },
      ownPassword
    );
    expect(asked.status).toBe(200);
    const token = tokenFromMail(mail.to(email).at(-1));
    const confirm = () =>
      request
        .post("/api/settings/verify-action")
        .send({ token, action: "delete-account" });
    const failing = vi
      .spyOn(Lobby.collection, "updateMany")
      .mockRejectedValueOnce(new Error("database down"));

    const refused = await confirm();

    failing.mockRestore();
    expect(refused.status).toBe(500);
    expect(refused.body).toEqual({ error: "Server error" });
    expect(await User.countDocuments({ username })).toBe(1);
    expect(await Profile.countDocuments({ username })).toBe(1);
    expect((await lobby.document()).players[username]).toBeDefined();

    expect((await confirm()).status).toBe(200);
    expect(await User.countDocuments({ username })).toBe(0);
    expect((await lobby.document()).players[username]).toBeUndefined();
  });
});

describe("a refused or repeated request changes only what it should", () => {
  it("keeps the only superadmin in their lobby when the deletion is refused", async () => {
    await User.deleteMany({ role: "superadmin" });
    const lobby = await createLobby({ members: 2 });
    await lobby.start();
    const [host] = lobby.players;
    await User.updateOne({ username: host.username }, { role: "superadmin" });
    const user = await User.findOne({ username: host.username });

    // The promoted account needs a staff session, which records the second factor.
    const refused = await applyLink(
      { ...host, email: user.email, cookie: cookieFor(user) },
      "delete-account",
      {},
      "delete-account"
    );

    expect(refused.status).toBe(409);
    const stored = await lobby.document();
    expect(stored.players[host.username]).toBeDefined();
    expect(stored.host).toBe(host.username);
    expect(stored.gameState.roster).toContain(host.username);
  });

  it("finishes a failed lobby leave when the same ban is sent again", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, banned] = lobby.players;
    const failing = vi
      .spyOn(Lobby.collection, "updateMany")
      .mockRejectedValueOnce(new Error("database down"));

    const first = await moderate("ban", banned.username);
    failing.mockRestore();
    expect(first.status).toBe(500);
    expect((await lobby.document()).players[banned.username]).toBeDefined();

    const again = await moderate("ban", banned.username);

    expect(again.status).toBe(400);
    expect((await lobby.document()).players[banned.username]).toBeUndefined();
  });

  it("does not take an unbanned player out of a lobby", async () => {
    const lobby = await createLobby({ members: 2 });
    const [, other] = lobby.players;

    const res = await moderate("ban", other.username, true);

    expect(res.status).toBe(400);
    expect((await lobby.document()).players[other.username]).toBeDefined();
  });
});
