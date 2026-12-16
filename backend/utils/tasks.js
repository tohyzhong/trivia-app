import cron from "node-cron";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import { getSocketIO } from "../socket.js";

const IDLE_LOBBY_MS = 30 * 60 * 1000;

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
};

export default runSchedulers;
