import { vi } from "vitest";
import { createLobby } from "./lobbyBuilder.js";

export const LIMIT_SECONDS = 30;
export const settings = { timePerQuestion: LIMIT_SECONDS };

export const stateOf = async (lobby) => (await lobby.document()).gameState;
export const after = (date, ms) => new Date(date.getTime() + ms);

// Waits up to 3 s of real time for `check` to pass: timers are faked, so only the I/O is real.
export async function until(check) {
  const start = performance.now();
  while (performance.now() - start < 3000) {
    if (await check()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  throw new Error("the state never changed");
}

// Gives pending database work 100 ms of real time to finish, so that a close which should not
// have happened has had its chance.
export async function settle() {
  const start = performance.now();
  while (performance.now() - start < 100) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

// A started lobby whose clock is faked: the round opened at the returned `openedAt`.
export async function fakedRound({
  members = 2,
  type = "versus-classic"
} = {}) {
  const lobby = await createLobby({ type, members, settings });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date());
  await lobby.start();
  const { lastUpdate: openedAt } = await stateOf(lobby);
  return { lobby, openedAt };
}
