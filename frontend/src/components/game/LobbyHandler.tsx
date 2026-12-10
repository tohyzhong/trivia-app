import React from "react";

import { useNavigate, useParams } from "react-router-dom";
import { useDispatch } from "react-redux";
import GameLoading from "./gamelobby/GameLoading";
import GameLobby from "./gamelobby/GameLobby";
import ConnectionProblem from "./gamelobby/ConnectionProblem";
import QuizDisplay from "./quiz/QuizDisplay";
import { clearLobby } from "../../redux/lobbySlice";
import { useSocket } from "../../context/SocketContext";
import { useLobbySession } from "../../hooks/useLobbySession";

const LOADING_MESSAGE = {
  connecting: "Connecting to the lobby . . .",
  reconnecting: "Connection lost. Reconnecting . . .",
  connected: "Loading Lobby . . .",
  blocked: ""
};

const LobbyHandler: React.FC = () => {
  const { lobbyId } = useParams();
  const socket = useSocket();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const session = useLobbySession(lobbyId);

  const handleLeave = () => {
    dispatch(clearLobby());
    navigate("/play", { state: { errorMessage: "You left the lobby." } });
  };

  if (session.connection === "blocked") {
    return <ConnectionProblem onRetry={session.retry} />;
  }
  if (!session.ready) {
    return <GameLoading message={LOADING_MESSAGE[session.connection]} />;
  }
  return session.status === "waiting" ? (
    <GameLobby
      lobbyId={lobbyId}
      lobbySettings={session.gameSettings}
      lobbyUsers={session.users}
      joinRequests={session.joinRequests}
      lobbyChat={session.chat}
      gameType={session.gameType}
      profilePictures={session.profilePictures}
      handleLeave={handleLeave}
      socket={socket}
      host={session.host}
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
      profilePictures={session.profilePictures}
      handleLeave={handleLeave}
      host={session.host}
    />
  );
};

export default LobbyHandler;
