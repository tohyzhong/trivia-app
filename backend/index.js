import app, { connectMongo } from "./server.js";
import http from "http";
import { initSocket } from "./socket.js";
import runSchedulers from "./utils/tasks.js";
import generateQuestions from "./utils/questionbank.js";
import { migrateLegacyLobbies } from "./game/transition.js";
import { backfillAnswerNames } from "./game/answerNames.js";
import { startClock } from "./game/clock.js";
import dotenv from "dotenv";

dotenv.config();

const server = http.createServer(app);
initSocket(server);

connectMongo().then(async () => {
  // Matches stored before phases existed end and waiting lobbies get a phase, before any request
  // reaches them.
  await migrateLegacyLobbies().catch((error) =>
    console.error("Migrating legacy lobbies failed", error)
  );

  // The first start after the answer names were introduced has none, and would suggest nothing.
  await backfillAnswerNames().catch((error) =>
    console.error("Backfilling answer names failed", error)
  );

  server.listen(process.env.PORT, () => {
    console.info(`Server is running on port ${process.env.PORT}`);
  });

  runSchedulers();
  // Closes and opens the rounds that fell due while the process was down, and sets the timers.
  startClock();

  if (process.env.NODE_ENV === "development") {
    generateQuestions();
  }
});
