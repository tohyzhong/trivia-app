import { useDispatch } from "react-redux";
import type { Dispatch } from "@reduxjs/toolkit";
import { playClickSound } from "../../../utils/soundManager";
import { setError } from "../../../redux/errorSlice";
import { api, failureOf } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";
import { useLeaveLobby } from "../../../hooks/useLeaveLobby";
import type { Squad } from "../../../types/lobby";

/** Moves the player to a team, under the same guard as the other buttons. */
const teamChoice =
  (
    lobbyId: string,
    run: ReturnType<typeof useBusy>["run"],
    failWith: (error: unknown, fallback: string) => void
  ) =>
  (team: Squad) => {
    playClickSound();
    return run(async () => {
      try {
        await api(`/api/lobby/team/${lobbyId}`, {
          method: "POST",
          body: { team }
        });
      } catch (error) {
        failWith(error, "Unable to choose a team.");
      }
    });
  };

/** Readies the player: false, with the reason shown, when that did not work. */
const sendReady = async (lobbyId: string, dispatch: Dispatch) => {
  try {
    await api(`/api/lobby/ready/${lobbyId}`, { method: "POST" });
    return true;
  } catch {
    dispatch(
      setError({
        errorMessage: "Unable to change ready status",
        success: false
      })
    );
    return false;
  }
};

/** Every button of the players panel. */
export const useLobbyActions = (
  lobbyId: string,
  gameType: string,
  handleLeave: () => void
) => {
  const dispatch = useDispatch();
  // One request at a time across every lobby button: a double click must not send twice.
  const { busy, run } = useBusy();
  const leave = useLeaveLobby(lobbyId, handleLeave);

  const failWith = (error: unknown, fallback: string) =>
    dispatch(
      setError({
        errorMessage: failureOf(error, fallback),
        success: false
      })
    );

  const readyUp = () => sendReady(lobbyId, dispatch);

  /** Readies the player, then runs `after` under the same guard. */
  const readyThen = (after?: () => void) => {
    playClickSound();
    return run(async () => {
      if (await readyUp()) after?.();
    });
  };

  /** `before` runs under the same guard; the lobby starts only if it answers true. */
  const start = (before?: () => Promise<boolean>) => {
    playClickSound();
    return run(async () => {
      if (before && !(await before())) return;
      try {
        await api(`/api/lobby/startlobby/${lobbyId}`, { method: "POST" });
      } catch (error) {
        failWith(error, "Unable to start lobby.");
      }
    });
  };

  const approve = (username: string) =>
    run(async () => {
      try {
        await api(`/api/lobby/approve/${lobbyId}`, {
          method: "POST",
          body: { usernameToApprove: username, gameType }
        });
        dispatch(setError({ errorMessage: "User approved.", success: true }));
      } catch (error) {
        failWith(error, "Error approving user.");
      }
    });

  // Rejecting a join request and kicking a player share one route.
  const removePlayer = (username: string, isRejection: boolean) => {
    if (!isRejection && !window.confirm(`Kick ${username} from the lobby?`)) {
      return;
    }
    return run(async () => {
      try {
        await api(`/api/lobby/kick/${lobbyId}`, {
          method: "POST",
          body: { usernameToKick: username, isRejection }
        });
      } catch (error) {
        failWith(error, "Error removing user.");
      }
    });
  };

  return {
    busy,
    ready: () => readyThen(),
    readyThen,
    readyUp,
    start,
    leave: () => run(() => leave()),
    leaveThen: (after: () => void) => run(() => leave(after)),
    choose: teamChoice(lobbyId, run, failWith),
    approve,
    removePlayer
  };
};
