import cron from "node-cron";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import {
  countFinishedDays,
  dayOf,
  ensurePuzzle,
  logPoolSize
} from "../game/daily.js";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import { getSocketIO } from "../socket.js";

const IDLE_LOBBY_MS = 30 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Deletes the lobbies nothing happened in for 30 minutes and announces each one that went. */
export async function removeIdleLobbies() {
  const idle = {
    lastActivity: { $lt: new Date(Date.now() - IDLE_LOBBY_MS) }
  };
  // One delete per lobby, so only a lobby that really went is announced.
  let removed = 0;
  for (;;) {
    const lobby = await Lobby.findOneAndDelete(idle);
    if (!lobby) return removed;
    removed += 1;
    getSocketIO().emit("lobbyDeleted", lobby.lobbyId);
  }
}

/** Closes every open report: the nightly reset. */
export async function clearReports() {
  await Profile.updateMany(
    { reports: { $nin: [null, {}] } },
    { $set: { reports: {} } }
  );
}

/**
 * Today's and tomorrow's daily puzzle are made here, never by a read, and a finished puzzle whose
 * count was lost is counted.
 */
export async function prepareDaily() {
  try {
    const now = Date.now();
    await ensurePuzzle(dayOf(now));
    await ensurePuzzle(dayOf(now + DAY_MS));
    await countFinishedDays();
  } catch (error) {
    console.error("Error preparing the daily puzzle:", error);
  }
}

const runSchedulers = () => {
  console.log("Initialising Cronjobs...");
  cron.schedule("*/30 * * * *", async () => {
    try {
      const removed = await removeIdleLobbies();
      if (removed > 0) console.log(`Deleted ${removed} inactive lobby(ies).`);
    } catch (error) {
      console.error("Error deleting inactive lobbies:", error);
    }
  });

  cron.schedule("*/30 * * * *", async () => {
    try {
      const purged = await purgeRetiredQuestions();
      if (purged > 0) console.log(`Purged ${purged} retired question(s).`);
    } catch (error) {
      console.error("Error purging retired questions:", error);
    }
  });

  cron.schedule("0 0 * * *", async () => {
    try {
      await clearReports();
      console.log("Cleared all user reports at midnight.");
    } catch (err) {
      console.error("Failed to reset reports:", err);
    }
  });

  // Every five minutes, and at start-up: a failed build is made good at the next check, and a check
  // that finds both puzzles made costs two reads.
  cron.schedule("*/5 * * * *", prepareDaily);
  return Promise.all([
    logPoolSize().catch((error) =>
      console.error("Error counting the daily puzzle pool:", error)
    ),
    prepareDaily()
  ]);
};

export default runSchedulers;
