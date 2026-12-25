// What a teams lobby asks of the routes: the choice of a side and its chat.
import Lobby from "../../models/Lobby.js";
import { boundedChatPush } from "../../game/chat.js";
import { emitSquadChat, emitUsers } from "../../game/roomEmits.js";
import { squadOf } from "../../game/squads.js";
import { PHASE, writeLobby } from "../../game/transition.js";
import { STARTED_MESSAGE } from "./shared.js";

// A player picks a side while the lobby waits; the start freezes the choices.
export async function chooseTeam(req, res) {
  try {
    const { lobbyId } = req.params;
    const { username } = req.user;
    const member = { lobbyId, [`players.${username}`]: { $exists: true } };

    const updatedLobby = await writeLobby(
      { ...member, "gameState.phase": PHASE.LOBBY },
      {
        $set: {
          [`players.${username}.team`]: req.body.team,
          lastActivity: new Date()
        }
      }
    );

    if (!updatedLobby) {
      if (!(await Lobby.exists(member))) {
        return res
          .status(404)
          .json({ message: "Lobby not found or player not in lobby." });
      }
      return res.status(409).json({ message: STARTED_MESSAGE });
    }

    emitUsers(lobbyId, updatedLobby);
    return res.status(200).json({ message: "Team chosen." });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error choosing a team" });
  }
}

// Team lines stay out of `chatMessages`, which the whole lobby room is sent. A match's teams are
// stored only while it runs, so having a side means the match is on.
export async function sendSquadLine(req, res, line) {
  const { lobbyId } = req.params;
  const { username } = req.user;
  const member = { lobbyId, [`players.${username}`]: { $exists: true } };

  const found = await Lobby.collection.findOne(
    { lobbyId },
    { projection: { "gameState.squads": 1, [`players.${username}`]: 1 } }
  );
  const side = squadOf(found?.gameState?.squads, username);
  // A member who left is still listed on a side: refused below as having no team chat.
  if (!side && !Object.hasOwn(found?.players ?? {}, username)) {
    return res.status(404).json({
      message: "Lobby not found or user not authorised to send messages."
    });
  }

  const lobby =
    side &&
    (await Lobby.collection.findOneAndUpdate(
      { ...member, [`gameState.squads.${side}`]: username },
      { $push: { [`gameState.squadChat.${side}`]: boundedChatPush(line) } },
      { returnDocument: "after" }
    ));
  if (!lobby) {
    return res
      .status(403)
      .json({ message: "Team chat is open only to a team during a match." });
  }

  const present = lobby.gameState.squads[side].filter((name) =>
    Object.hasOwn(lobby.players, name)
  );
  emitSquadChat(present, line);
  return res.status(200).json({ message: "Chat message sent successfully" });
}
