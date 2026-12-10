import { backfillAnswerNames } from "./game/answerNames.js";
import app, { connectMongo } from "./server.js";
import http from "http";
import { initSocket } from "./socket.js";
import runSchedulers from "./utils/tasks.js";
import generateQuestions from "./utils/questionbank.js";
import dotenv from "dotenv";

dotenv.config();

const server = http.createServer(app);
initSocket(server);

connectMongo().then(async () => {
  // The first start after the answer names were introduced has none, and would suggest nothing.
  await backfillAnswerNames().catch((error) =>
    console.error("Backfilling answer names failed", error)
  );

  server.listen(process.env.PORT, () => {
    console.info(`Server is running on port ${process.env.PORT}`);
  });

  runSchedulers();

  if (process.env.NODE_ENV === "development") {
    generateQuestions();
  }
});
