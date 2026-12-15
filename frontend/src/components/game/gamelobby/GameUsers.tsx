import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import defaultAvatar from "../../../assets/default-avatar.jpg";

import { playClickSound } from "../../../utils/soundManager";
import { setError } from "../../../redux/errorSlice";
import { FaExclamation } from "react-icons/fa";
import ReportUser from "./ReportUser";
import { api, ApiError } from "../../../utils/api";
import { useBusy } from "../../../hooks/useBusy";

interface GameUsersProps {
  lobbyId: string;
  usernames: { [key: string]: { [key: string]: boolean | string } };
  profilePictures: { [key: string]: string };
  joinRequests: { [key: string]: { [key: string]: boolean | string } };
  gameType: string;
  handleLeave: () => void;
  host?: string;
}

const GameUsers: React.FC<GameUsersProps> = (props) => {
  const {
    lobbyId,
    usernames,
    profilePictures,
    joinRequests,
    gameType,
    handleLeave,
    host
  } = props;
  const loggedInUser = useSelector((state: RootState) => state.user.username);

  const alreadyIn = Object.keys(usernames || {});

  // Render all users and avatars
  const dispatch = useDispatch();

  // One request at a time across every lobby button: a double click must not send twice.
  const { busy, run } = useBusy();

  const failWith = (error: unknown, fallback: string) =>
    dispatch(
      setError({
        errorMessage: error instanceof ApiError ? error.message : fallback,
        success: false
      })
    );

  // Ready button
  const handleReady = () => {
    playClickSound();
    return run(async () => {
      try {
        await api(`/api/lobby/ready/${lobbyId}`, { method: "POST" });
      } catch {
        dispatch(
          setError({
            errorMessage: "Unable to change ready status",
            success: false
          })
        );
      }
    });
  };

  // Start button
  const handleStart = () => {
    playClickSound();
    return run(async () => {
      try {
        await api(`/api/lobby/startlobby/${lobbyId}`, { method: "POST" });
      } catch (error) {
        failWith(error, "Unable to start lobby.");
      }
    });
  };

  // Leaving Lobby
  const handleLeaveLocal = () => {
    playClickSound();
    return run(async () => {
      try {
        await api(`/api/lobby/leave/${lobbyId}`, {
          method: "POST",
          body: { player: loggedInUser }
        });
      } catch (error) {
        // 404: the player is already out (a lost reply, a kick, a deleted lobby), which is what leaving asked for.
        if (!(error instanceof ApiError && error.status === 404)) {
          dispatch(
            setError({ errorMessage: "Error leaving lobby.", success: false })
          );
          return;
        }
      }
      handleLeave();
    });
  };

  const handleApprove = (username: string) =>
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

  // User report handlers
  const [reportPopupActive, setReportPopupActive] = useState(false);
  const [usernameToReport, setUsernameToReport] = useState("");
  const handleReport = async (username: string) => {
    setReportPopupActive(true);
    setUsernameToReport(username);
  };

  return (
    <div className="game-lobby-users">
      {!gameType.includes("solo") ? (
        <div className="game-lobby-users-header">
          <h1>Players</h1>
          <button
            className="invite-link"
            onClick={() => {
              navigator.clipboard.writeText(
                `${window.location.origin}/play/join/${lobbyId}`
              );
              dispatch(
                setError({ errorMessage: "Invite Link Copied!", success: true })
              );
            }}
          >
            Copy Invite Link
          </button>
        </div>
      ) : (
        <div className="game-lobby-users-header-solo">
          <h1>Players</h1>
        </div>
      )}

      {reportPopupActive && (
        <ReportUser
          username={usernameToReport}
          setActive={setReportPopupActive}
          lobbyId={lobbyId}
        />
      )}

      <div className="game-lobby-users-list">
        {[
          ...Object.keys(usernames ?? {}),
          ...Object.keys(joinRequests ?? {})
        ].map((username, index) => {
          const profilePic =
            profilePictures?.[username] ||
            joinRequests?.[username]?.profilePicture ||
            defaultAvatar;
          const isReady = usernames[username]?.ready || false;
          const isPending = !alreadyIn.includes(username);
          return (
            <ul
              key={username + index}
              className={
                isPending
                  ? "game-lobby-user-pending-approval"
                  : "game-lobby-user"
              }
            >
              <img
                src={String(profilePic)}
                alt={username + "'s Profile Picture"}
              />
              <h3 className="username-lobby">
                {username === host ? host + " (Host)" : username}
                {username !== loggedInUser && (
                  <span
                    className="report-button"
                    onClick={() => handleReport(username)}
                    title="Report User"
                    style={{ cursor: "pointer", marginLeft: "10px" }}
                  >
                    <FaExclamation
                      color="red"
                      style={{ verticalAlign: "middle" }}
                    />
                  </span>
                )}
              </h3>

              {!isPending && (
                <h3 className={isReady ? "state-ready" : "state-notready"}>
                  {isReady ? "Ready" : "Not Ready"}
                </h3>
              )}

              {loggedInUser === host && isPending && (
                <>
                  <button
                    className="approve-join"
                    disabled={busy}
                    onClick={() => handleApprove(username)}
                  >
                    Approve
                  </button>
                  <button
                    className="kick-user"
                    disabled={busy}
                    onClick={() => removePlayer(username, true)}
                  >
                    Reject
                  </button>
                </>
              )}

              {loggedInUser === host && username !== host && !isPending && (
                <button
                  className="kick-user"
                  disabled={busy}
                  onClick={() => removePlayer(username, false)}
                >
                  Kick
                </button>
              )}
            </ul>
          );
        })}
      </div>
      <div className="game-lobby-buttons">
        <button
          className="leave-button"
          disabled={busy}
          onClick={handleLeaveLocal}
        >
          Leave
        </button>
        <button className="ready-button" disabled={busy} onClick={handleReady}>
          Ready
        </button>
        {loggedInUser === host && (
          <button
            className="start-button"
            disabled={busy}
            onClick={handleStart}
          >
            Start
          </button>
        )}
      </div>
    </div>
  );
};

export default GameUsers;
