import React from "react";

import { useNavigate, useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import GameLoading from "./gamelobby/GameLoading";
import GameLobby from "./gamelobby/GameLobby";
import { useSettingsDraft } from "./gamelobby/useSettingsDraft";
import ConnectionProblem from "./gamelobby/ConnectionProblem";
import QuizDisplay from "./quiz/QuizDisplay";
import { maxLivesOf } from "./quiz/livesView";
import { useOpenResults } from "./results/useOpenResults";
import { clearLobby } from "../../redux/lobbySlice";
import { setError } from "../../redux/errorSlice";
import { useLobbySession } from "../../hooks/useLobbySession";
import { useSocketEvent } from "../../hooks/useSocketEvent";

const LOADING_MESSAGE = {
  connecting: "Connecting to the lobby . . .",
  reconnecting: "Connection lost. Reconnecting . . .",
  connected: "Loading Lobby . . .",
  blocked: ""
};

const LobbyHandler: React.FC = () => {
  const { lobbyId } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const session = useLobbySession(lobbyId);
  // Held here: the lobby screen gives way to the loader while the connection is down.
  const draft = useSettingsDraft(session.gameSettings, lobbyId);
  const finished = useOpenResults(
    lobbyId,
    session.ready,
    session.status === "waiting" ? session.gameState?.lastMatch : undefined
  );

  const leaveWith = (errorMessage: string, success: boolean) => {
    dispatch(clearLobby());
    dispatch(setError({ errorMessage, success }));
    navigate("/play");
  };
  const handleLeave = () => leaveWith("You left the lobby.", true);

  // The server deletes a lobby nobody has used for a while, whether it is waiting or in a game.
  useSocketEvent("lobbyDeleted", (deletedLobbyId: string) => {
    if (deletedLobbyId === lobbyId) {
      leaveWith("This lobby was closed because it was idle.", false);
    }
  });

  if (session.connection === "blocked") {
    return <ConnectionProblem onRetry={session.retry} />;
  }
  if (!session.ready) {
    return <GameLoading message={LOADING_MESSAGE[session.connection]} />;
  }
  return session.status === "waiting" ? (
    <GameLobby
      lobbyId={lobbyId}
      code={session.code}
      lobbySettings={session.gameSettings}
      lobbyUsers={session.users}
      joinRequests={session.joinRequests}
      lobbyChat={session.chat}
      gameType={session.gameType}
      draft={draft}
      profilePictures={session.profilePictures}
      handleLeave={handleLeave}
      host={session.host}
      lastMatch={finished.results}
      onCloseResults={finished.close}
    />
  ) : (
    <QuizDisplay
      lobbyId={lobbyId}
      lobbyChat={session.chat}
      gameType={session.gameType}
      gameState={session.gameState}
      serverNow={session.serverNow}
      timeLimit={session.gameSettings.timePerQuestion}
      totalQuestions={session.gameSettings.numQuestions}
      maxLives={maxLivesOf(session.gameSettings)}
      ruleset={session.gameSettings.ruleset}
      profilePictures={session.profilePictures}
      players={session.users}
      handleLeave={handleLeave}
      host={session.host}
    />
  );
};

export default LobbyHandler;
