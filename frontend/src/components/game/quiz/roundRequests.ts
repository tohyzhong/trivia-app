import { api } from "../../../utils/api";
import type { OwnSelection } from "../../../types/lobby";

/** Locks in (or unlocks) the player's own answer; the stored pick comes back so a missed socket message does not hide it. A refusal throws an ApiError carrying the server's message. */
export async function setLock(
  lobbyId: string,
  round: number,
  locked: boolean,
  onOwnSelection: (selection: OwnSelection) => void
): Promise<void> {
  const body = await api<{ ownSelection?: OwnSelection } | null>(
    `/api/lobby/lock/${lobbyId}`,
    {
      method: "POST",
      body: { round, locked },
      fallback: "Could not lock in your answer."
    }
  );
  if (body?.ownSelection) onOwnSelection(body.ownSelection);
}

/** Tells the server this player is ready for the next round; the new state arrives in the next frame. */
export const sendReady = (lobbyId: string, round: number) =>
  api(`/api/lobby/intermission-ready/${lobbyId}`, {
    method: "POST",
    body: { round },
    fallback: "Could not mark you as ready."
  });
