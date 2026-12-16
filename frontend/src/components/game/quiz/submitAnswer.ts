import { api } from "../../../utils/api";
import { useReportError } from "../../../hooks/useReportError";
import type { OwnSelection } from "../../../types/lobby";

/**
 * Sends one answer for a round and hands the stored pick back, so a missed socket message does not
 * hide it. A refusal or a lost connection is shown to the player with its reason.
 */
export function useSubmitAnswer(
  lobbyId: string,
  round: number,
  onOwnSelection: (selection: OwnSelection) => void
) {
  const reportError = useReportError();

  return async (option: number | string) => {
    try {
      const body = await api<{ ownSelection?: OwnSelection } | null>(
        `/api/lobby/submit/${lobbyId}`,
        {
          method: "POST",
          body: { round, option },
          fallback: "Could not send your answer."
        }
      );
      if (body?.ownSelection) onOwnSelection(body.ownSelection);
    } catch (error) {
      reportError(error);
    }
  };
}
