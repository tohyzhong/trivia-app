import { createLobby } from "./lobbyBuilder.js";
import { request } from "./testApp.js";

export const choose = (lobby, player, team, base = "lobby") =>
  request
    .post(`/api/${base}/team/${lobby.lobbyId}`)
    .set("Cookie", player.cookie)
    .send({ team });

// A versus lobby with teams on, each player on the side `sides` names at its place.
export async function teamsLobby(sides, options = {}) {
  const lobby = await createLobby({
    members: sides.length,
    ...options,
    settings: { teams: true, ...options.settings }
  });
  for (const [i, side] of sides.entries()) {
    if (side) await choose(lobby, lobby.players[i], side);
  }
  return lobby;
}
