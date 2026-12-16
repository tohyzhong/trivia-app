import { afterEach, describe, expect, it, vi } from "vitest";
import Lobby from "../models/Lobby.js";
import { after, fakedRound } from "./helpers/clockFixtures.js";
import { socketFake } from "./helpers/fakes.js";
import { request } from "./helpers/testApp.js";

afterEach(() => vi.useRealTimers());

// What the latest state frame says about each of `players`, as a client receives it.
function shownTo(players) {
  const frame = socketFake.emitted.findLast((f) => f.event === "updateState");
  const { playerStates } = JSON.parse(JSON.stringify(frame.payload.gameState));
  return players.map((player) => playerStates[player.username]);
}

const answerAt = async (lobby, openedAt, ms, player, option) => {
  vi.setSystemTime(after(openedAt, ms));
  await lobby.submit(player, option);
};

const expectNoAnswerShown = (state) => {
  expect(state).not.toHaveProperty("selectedOption");
  expect(state).not.toHaveProperty("answerTimeMs");
  expect(state).not.toHaveProperty("near");
};

// Points for a 30 second round: 100 inside the first 3 seconds, then
// 100 * exp(-0.8 * (elapsed - 3) / 27), so 97 at 4 seconds. A second correct round in a row
// adds 10.
describe("the revealed state of a classic round", () => {
  it("shows each answer, its time and the points it gained", async () => {
    const { lobby, openedAt } = await fakedRound({ members: 3 });
    const [a, b, c] = lobby.players;
    const correct = await lobby.correctOption();
    const wrong = correct === 1 ? 2 : 1;

    await answerAt(lobby, openedAt, 4000, a, correct);
    await answerAt(lobby, openedAt, 6500, b, wrong);
    shownTo([a, b]).forEach(expectNoAnswerShown);

    vi.setSystemTime(after(openedAt, 31_000));
    await lobby.closeDue();

    const [shownA, shownB, shownC] = shownTo([a, b, c]);
    expect(shownA).toMatchObject({
      selectedOption: correct,
      answerTimeMs: 4000,
      correctScore: 97,
      streakBonus: 0
    });
    expect(shownB).toMatchObject({
      selectedOption: wrong,
      answerTimeMs: 6500,
      correctScore: 0,
      streakBonus: 0
    });
    expect(shownC).toMatchObject({ selectedOption: 0, correctScore: 0 });
    expect(shownC).not.toHaveProperty("answerTimeMs");
    expect(shownA).not.toHaveProperty("near");
  });

  it("times the next round from its own opening and shows the streak bonus", async () => {
    const { lobby, openedAt } = await fakedRound({
      members: 1,
      type: "solo-classic"
    });
    const [player] = lobby.players;
    await answerAt(lobby, openedAt, 4000, player, await lobby.correctOption());
    await lobby.lockAll();

    vi.setSystemTime(after(openedAt, 8000));
    await lobby.advance(player);
    await answerAt(
      lobby,
      openedAt,
      10_000,
      player,
      await lobby.correctOption()
    );
    await lobby.lockAll();

    expect(shownTo([player])[0]).toMatchObject({
      answerTimeMs: 2000,
      correctScore: 100,
      streakBonus: 10
    });
  });
});

describe("the revealed state of a knowledge round", () => {
  async function closedRound() {
    const { lobby, openedAt } = await fakedRound({
      members: 4,
      type: "versus-knowledge"
    });
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { "gameState.question.correctOption": "Distracted Boyfriend" } }
    );
    const [typo, junk, exact, silent] = lobby.players;
    await answerAt(lobby, openedAt, 1000, typo, "distracted boyfreind");
    await answerAt(lobby, openedAt, 2000, junk, "asdfgh");
    await answerAt(lobby, openedAt, 3000, exact, "Distracted Boyfriend");
    shownTo([typo, junk, exact]).forEach(expectNoAnswerShown);

    vi.setSystemTime(after(openedAt, 31_000));
    await lobby.closeDue();
    return { lobby, typo, junk, exact, silent };
  }

  it("marks a wrong answer that is nearly right, and gives it no points", async () => {
    const { typo, junk, exact, silent } = await closedRound();

    const [shownTypo, shownJunk, shownExact, shownSilent] = shownTo([
      typo,
      junk,
      exact,
      silent
    ]);

    expect(shownTypo).toMatchObject({
      selectedOption: "distracted boyfreind",
      answerTimeMs: 1000,
      near: true,
      correctScore: 0,
      score: 0
    });
    expect(shownJunk).toMatchObject({ near: false, correctScore: 0 });
    expect(shownExact).toMatchObject({ near: false, correctScore: 100 });
    expect(shownSilent).toMatchObject({ selectedOption: "" });
    expect(shownSilent).not.toHaveProperty("near");
    expect(shownSilent).not.toHaveProperty("answerTimeMs");
  });

  it("decides nearness when the round closes, not for each state sent", async () => {
    const { lobby, typo } = await closedRound();
    await Lobby.collection.updateOne(
      { lobbyId: lobby.lobbyId },
      { $set: { [`gameState.answers.${typo.username}.near`]: false } }
    );

    const res = await request
      .post(`/api/lobby/connect/${lobby.lobbyId}`)
      .set("Cookie", typo.cookie)
      .send({});

    const { playerStates } = res.body.lobbyDetails.gameState;
    expect(playerStates[typo.username].near).toBe(false);
  });
});
