import cron from "node-cron";
import Lobby from "../models/Lobby.js";
import Profile from "../models/Profile.js";
import { purgeRetiredQuestions } from "../game/questionBank.js";
import { getSocketIO } from "../socket.js";

const runSchedulers = () => {
  console.log("Initialising Cronjobs...");
  cron.schedule("*/30 * * * *", async () => {
    console.log(
      "Clearing lobbies that have been inactive for more than 30 minutes"
    );

    try {
      const socketIO = getSocketIO();
      const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

      const lobbies = await Lobby.find({
        lastActivity: { $lt: thirtyMinutesAgo }
      });

      console.log(`Found ${lobbies.length} to delete.`);

      const result = await Lobby.deleteMany({
        lastActivity: { $lt: thirtyMinutesAgo }
      });

      if (result.deletedCount > 0) {
        console.log(`Deleted ${result.deletedCount} inactive lobby(ies).`);

        lobbies.forEach((lobby) => {
          socketIO.emit("lobbyDeleted", lobby.lobbyId);
        });
      } else {
        console.log("No inactive lobbies to delete.");
      }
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
      await Profile.updateMany({}, { $set: { reports: {} } });
      console.log("Cleared all user reports at midnight.");
    } catch (err) {
      console.error("Failed to reset reports:", err);
    }
  });
};

export default runSchedulers;
