import { Server } from "socket.io";
import cookie from "cookie";
import Lobby from "./models/Lobby.js";
import { boundedChatPush, systemLine } from "./game/chat.js";
import { joinLobbyRoom, lobbyOf } from "./game/membership.js";
import { ownSelection, publicGameState } from "./game/publicState.js";
import { squadLines } from "./game/squads.js";
import { OUTDATED_MESSAGE, isCurrentClient } from "./utils/clientVersion.js";
import { hit } from "./utils/limits.js";
import { ALLOWED_ORIGINS } from "./utils/origin.js";
import {
  resolveGuest,
  resolveSession,
  sessionCookieName
} from "./utils/session.js";

// A rejected promise must not stop live games; an uncaught exception still crashes so the host restarts the process.
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});

let io;

// A browser always sends its Origin, so a foreign page cannot open a socket with a visitor's cookie.
// A client that sends none is not a browser, and it still needs a valid session.
const originAllowed = (req, callback) => {
  const { origin } = req.headers;
  callback(null, !origin || ALLOWED_ORIGINS.has(origin));
};

export const DISCONNECT_GRACE_MS = 2000;

// One pending announcement per account, however many of its sockets drop: the last drop starts the
// grace and any connection of the account within it cancels it.
const pendingDepartures = new Map();

function scheduleDeparture(username) {
  clearTimeout(pendingDepartures.get(username));
  pendingDepartures.set(
    username,
    // unref so a pending check never holds the process open.
    setTimeout(() => {
      pendingDepartures.delete(username);
      announceDeparture(username);
    }, DISCONNECT_GRACE_MS).unref()
  );
}

function cancelDeparture(username) {
  clearTimeout(pendingDepartures.get(username));
  pendingDepartures.delete(username);
}

// Tells the player's lobby that the account has gone, once its last tab has closed: no socket of the
// account is left in its room after the grace.
async function announceDeparture(username) {
  try {
    if ((await io.in(`user:${username}`).fetchSockets()).length) return;
    const lobby = await Lobby.collection.findOneAndUpdate(
      { [`players.${username}`]: { $exists: true } },
      {
        $push: {
          chatMessages: boundedChatPush(
            systemLine(`${username} has disconnected.`)
          )
        },
        $set: { lastActivity: new Date() }
      },
      { returnDocument: "after" }
    );
    if (lobby) {
      const { chatMessages } = lobby;
      io.to(lobby.lobbyId).emit("updateChat", { chatMessages });
    }
  } catch (err) {
    console.error(err);
  }
}

// What a client that missed a broadcast needs: the lobby it is in now and the public state a
// broadcast carries, or nothing when it is in none.
function resyncReply(lobby, username) {
  const serverNow = new Date();
  // `lobbyId` names the lobby the answer is for: null when the player is in none.
  if (!lobby) {
    return {
      lobbyId: null,
      status: null,
      gameState: null,
      ownSelection: null,
      serverNow
    };
  }
  const { gameState } = lobby;
  return {
    lobbyId: lobby.lobbyId,
    // Whether it is waiting or in a match: a client that missed the change learns it here.
    status: lobby.status ?? null,
    gameState: gameState ? publicGameState(lobby) : null,
    ownSelection: gameState ? ownSelection(lobby, username) : null,
    squadChat: squadLines(gameState, username),
    // Who is in the lobby and how it is set: their broadcasts are not sent again either.
    players: lobby.players,
    host: lobby.host,
    gameSettings: lobby.gameSettings,
    joinRequests: lobby.joinRequests ?? {},
    serverNow
  };
}

async function answerResync(username, ack) {
  if (typeof ack !== "function") return;
  const { allowed, retryAfter } = hit(`resync:${username}`, 10, 10_000);
  if (!allowed) return ack({ retryAfter });
  try {
    const lobby = await lobbyOf(username, {
      lobbyId: 1,
      status: 1,
      gameType: 1,
      gameState: 1,
      players: 1,
      host: 1,
      gameSettings: 1,
      joinRequests: 1
    });
    ack(resyncReply(lobby, username));
  } catch (err) {
    console.error(err);
    ack({ error: "resync failed" });
  }
}

async function joinOwnLobby(socket, username) {
  try {
    const lobby = await lobbyOf(username, { lobbyId: 1 });
    if (!lobby || !socket.connected) return;
    await joinLobbyRoom(io, username, lobby.lobbyId);
  } catch (err) {
    console.error(err);
  }
}

export function initSocket(server) {
  io = new Server(server, {
    cors: {
      origin: [...ALLOWED_ORIGINS],
      methods: ["GET", "POST"],
      credentials: true
    },
    allowRequest: originAllowed,
    // Polling is the fallback for networks that block WebSockets.
    transports: ["websocket", "polling"],
    maxHttpBufferSize: 1e4,
    connectTimeout: 10000
  });

  io.use((socket, next) =>
    isCurrentClient(socket.handshake.auth?.clientVersion)
      ? next()
      : next(new Error(OUTDATED_MESSAGE))
  );

  io.use(async (socket, next) => {
    const cookies = socket.handshake.headers.cookie;
    const parsed = cookie.parse(cookies || "");

    try {
      const token = parsed[sessionCookieName()];
      const user = resolveGuest(token) ?? (await resolveSession(token))?.user;
      if (!user) return next(new Error("Authentication error"));
      socket.user = user;
      next();
    } catch (err) {
      // The session may be fine: the client retries instead of signing the player out.
      console.error(err);
      next(new Error("Session check failed"));
    }
  });

  io.on("connection", async (socket) => {
    const { username, gameBan } = socket.user;
    // Every tab of an account is in this room; events meant for one player go to it. It is joined
    // before the lobby is read, so an approval that lands during the read still reaches this socket.
    socket.join(`user:${username}`);
    cancelDeparture(username);
    console.log(`User ${username} connected with socket ${socket.id}`);

    socket.on("disconnect", () => {
      console.log(`User ${username} (${socket.id}) disconnected`);
      // A reload or a network blip reconnects within the grace.
      scheduleDeparture(username);
    });

    // A client samples this to learn how far its clock is from the server's.
    socket.on("time", (ack) => {
      if (typeof ack === "function") ack({ serverNow: new Date() });
    });

    // Heals a client that missed a broadcast: the same public state a broadcast carries, for the lobby
    // the database says the player is in now (the client names none), or null when there is none.
    socket.on("resync", (ack) => answerResync(username, ack));

    if (!gameBan) await joinOwnLobby(socket, username);
  });

  return io;
}

export function getSocketIO() {
  if (!io) {
    throw new Error("Socket.IO not initialized. Call initSocket first.");
  }
  return io;
}
