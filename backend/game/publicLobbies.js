import Lobby from "../models/Lobby.js";
import { NOT_SOLO } from "./rules.js";

const DEFAULT_PUBLIC_PAGE_SIZE = 50;

// A lobby listing names its players and shows their pictures; nothing else about a player leaves the lobby.
const listedPlayers = (players = {}) =>
  Object.fromEntries(
    Object.entries(players).map(([name, player]) => [
      name,
      { profilePicture: player?.profilePicture }
    ])
  );

/** One page of the lobbies a player can ask to join, newest first. */
export async function listPublicLobbies({
  page = 1,
  limit = DEFAULT_PUBLIC_PAGE_SIZE
}) {
  const found = await Lobby.find({
    status: "waiting",
    "gameSettings.publicVisible": true,
    gameType: NOT_SOLO
  })
    .select("lobbyId host players gameType gameSettings")
    .sort({ createdAt: -1, _id: -1 })
    .skip((Number(page) - 1) * Number(limit))
    .limit(Number(limit))
    .lean();

  return found.map(({ _id, players, ...lobby }) => ({
    ...lobby,
    players: listedPlayers(players)
  }));
}
