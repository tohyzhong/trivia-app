import ClassicQuestion from "../../models/ClassicQuestion.js";
import KnowledgeQuestion from "../../models/KnowledgeQuestion.js";
import { tryTick } from "../../game/clock.js";
import Lobby from "../../models/Lobby.js";
import { request } from "./testApp.js";
import { createUser, guestSession, loginAs } from "./users.js";

const DEFAULT_SETTINGS = {
  name: "Test lobby",
  difficulty: 5,
  categories: ["General"],
  publicVisible: false,
  numQuestions: 3,
  timePerQuestion: 60
};

function expectOk(res, step) {
  if (res.status >= 300) {
    throw new Error(
      `${step} failed: ${res.status} ${JSON.stringify(res.body)}`
    );
  }
  return res;
}

// Creating any lobby needs a classic category, so classic questions are always stored.
async function seedQuestions(type, count) {
  const rows = Array.from({ length: count }, (_, i) => i + 1);
  await ClassicQuestion.insertMany(
    rows.map((n) => ({
      question: `Question ${n}?`,
      options: ["A", "B", "C", "D"],
      correctOption: 1 + (n % 4),
      explanation: `Answer ${n}`,
      category: "General",
      difficulty: 1,
      approved: true
    }))
  );
  if (type.includes("knowledge")) {
    await KnowledgeQuestion.insertMany(
      rows.map((n) => ({
        question: `meme${n}.jpg`,
        correctOption: `Meme ${n}`,
        difficulty: 1,
        approved: true
      }))
    );
  }
}

// A knowledge lobby has the community switch where a classic one has categories.
function settingsFor(type, { categories, ...shared }) {
  return type.includes("knowledge")
    ? { community: false, ...shared }
    : { categories, ...shared };
}

// `members` new accounts, named by `usernames` when given, each signed in.
async function signedIn(members, usernames) {
  const players = [];
  for (let i = 0; i < members; i++) {
    const { username } = await createUser(
      usernames ? { username: usernames[i] } : undefined
    );
    players.push({ username, cookie: await loginAs(request, { username }) });
  }
  return players;
}

async function addMember(lobbyId, host, member, gameType) {
  expectOk(
    await request
      .post(`/api/lobby/requestjoin/${lobbyId}`)
      .set("Cookie", member.cookie)
      .send({ player: member.username }),
    "requestjoin"
  );
  expectOk(
    await request
      .post(`/api/lobby/approve/${lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ usernameToApprove: member.username, gameType }),
    "approve"
  );
}

/**
 * Creates a lobby of `type` with `members` logged-in players through the real routes: the first
 * player hosts, the rest request to join and are approved, settings are saved and everyone is ready.
 * `usernames` names the players in order, for tests that depend on the names; the default is
 * generated names. With `guest` the one player is a guest session, whatever `members` says. Returns the players ({ username, cookie }) and the game actions as calls on the
 * real routes.
 */
export async function createLobby({
  type = "versus-classic",
  members = 2,
  usernames,
  guest = false,
  settings = {}
} = {}) {
  const gameSettings = { ...DEFAULT_SETTINGS, ...settings };
  await seedQuestions(type, gameSettings.numQuestions);

  const players = guest
    ? [await guestSession(request)]
    : await signedIn(members, usernames);
  const [host, ...guests] = players;

  const base = type.includes("knowledge")
    ? "/api/knowledgelobby"
    : "/api/lobby";
  const created = expectOk(
    await request
      .post(`${base}/create`)
      .set("Cookie", host.cookie)
      .send({ gameType: type, player: host.username }),
    "create"
  );
  const lobbyId = created.body.lobbyId;

  for (const guest of guests) await addMember(lobbyId, host, guest, type);
  expectOk(
    await request
      .post(`${base}/updateSettings/${lobbyId}`)
      .set("Cookie", host.cookie)
      .send({ gameSettings: settingsFor(type, gameSettings) }),
    "updateSettings"
  );
  for (const player of players) {
    expectOk(
      await request
        .post(`/api/lobby/ready/${lobbyId}`)
        .set("Cookie", player.cookie)
        .send({ player: player.username }),
      "ready"
    );
  }

  const as = (player) => ({ Cookie: player.cookie });
  return {
    lobbyId,
    players,
    host,
    document: () => Lobby.collection.findOne({ lobbyId }),
    // Moves the open round's whole clock (open time, deadline, close) as if it opened at `date`.
    async openedAt(date) {
      const { gameSettings } = await Lobby.collection.findOne({ lobbyId });
      const deadlineAt = new Date(
        date.getTime() + gameSettings.timePerQuestion * 1000
      );
      return Lobby.collection.updateOne(
        { lobbyId },
        {
          $set: {
            "gameState.lastUpdate": date,
            "gameState.deadlineAt": deadlineAt,
            "gameState.closeAt": new Date(deadlineAt.getTime() + 500)
          }
        }
      );
    },
    openedSecondsAgo(seconds) {
      return this.openedAt(new Date(Date.now() - seconds * 1000));
    },
    async correctOption() {
      return (await Lobby.collection.findOne({ lobbyId })).gameState.question
        .correctOption;
    },
    async start() {
      return expectOk(
        await request.post(`/api/lobby/startlobby/${lobbyId}`).set(as(host)),
        "startlobby"
      );
    },
    submit: (player, option) =>
      request
        .post(`/api/lobby/submit/${lobbyId}`)
        .set(as(player))
        .send({ user: player.username, option }),
    // Locks the answer in (or unlocks it) for the round that is open unless `round` names one.
    async lock(player, { locked = true, round } = {}) {
      const open =
        round ?? (await Lobby.collection.findOne({ lobbyId })).gameState.round;
      return request
        .post(`/api/lobby/lock/${lobbyId}`)
        .set(as(player))
        .send({ round: open, locked });
    },
    // Every player presses Ready, which a finished match has switched off.
    async readyAll() {
      for (const player of players) {
        await request.post(`/api/lobby/ready/${lobbyId}`).set(as(player));
      }
    },
    leave: (player) =>
      request.post(`/api/lobby/leave/${lobbyId}`).set(as(player)).send({}),
    // Locks in every player's answer, so the round closes if all of them have answered.
    async lockAll() {
      for (const player of players) await this.lock(player);
    },
    // Marks the player ready for the next round (the Ready button).
    advance: (player, body = {}) =>
      request
        .post(`/api/lobby/intermission-ready/${lobbyId}`)
        .set(as(player))
        .send(body),
    // Answers correctly and locks in: the round closes once every player present has done so.
    async answerAndLock(player) {
      const answered = await this.submit(player, await this.correctOption());
      return { answered, locked: await this.lock(player) };
    },
    // Runs what the server's clock does when the lobby is due, closing a round whose time is up.
    closeDue: () => tryTick(lobbyId)
  };
}
