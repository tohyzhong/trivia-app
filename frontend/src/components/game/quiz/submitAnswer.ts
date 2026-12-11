import type { OwnSelection } from "./QuizDisplay";

/** Sends one answer for a round and hands the stored pick back, so a missed socket message does not hide it. */
export async function submitAnswer(
  lobbyId: string,
  round: number,
  option: number | string,
  onOwnSelection: (selection: OwnSelection) => void
): Promise<void> {
  const res = await fetch(
    `${import.meta.env.VITE_API_URL}/api/lobby/submit/${lobbyId}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ round, option })
    }
  );
  const body = res.ok ? await res.json() : null;
  if (body?.ownSelection) onOwnSelection(body.ownSelection);
}
