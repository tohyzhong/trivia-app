import { api } from "../../../utils/api";
import type { OwnSelection } from "./QuizDisplay";

/** Sends one answer for a round and hands the stored pick back, so a missed socket message does not hide it. A refusal throws an ApiError carrying the server's message. */
export async function submitAnswer(
  lobbyId: string,
  round: number,
  option: number | string,
  onOwnSelection: (selection: OwnSelection) => void
): Promise<void> {
  const body = await api<{ ownSelection?: OwnSelection } | null>(
    `/api/lobby/submit/${lobbyId}`,
    {
      method: "POST",
      body: { round, option },
      fallback: "Could not send your answer."
    }
  );
  if (body?.ownSelection) onOwnSelection(body.ownSelection);
}
