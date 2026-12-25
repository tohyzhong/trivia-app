import React from "react";
import GameChat from "../gamelobby/GameChat";
import { motion } from "framer-motion";

import { useInitSound } from "../../../hooks/useInitSound";
import SoundPage from "../subcomponents/SoundPage";
import CurrencyBar from "../subcomponents/CurrencyBar";
import RoundActions from "./RoundActions";
import LobbyDetails from "./LobbyDetails";
import ReportableQuestion from "./ReportableQuestion";
import RoundTimer from "./RoundTimer";
import { useQuizRound } from "./useQuizRound";
import type { ChatMessage, GameState } from "../../../types/lobby";
import { useIsPhone } from "../../../hooks/useIsPhone";
import "../../../styles/phone.css";
import "../../../styles/phone-shell.css";
import "../../../styles/phone-quiz.css";

interface QuizDisplayProps {
  lobbyId: string;
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  gameType: string;
  gameState: GameState;
  serverNow: Date;
  timeLimit: number;
  totalQuestions: number;
  handleLeave: () => void;
  host: string;
}

const QuizDisplay: React.FC<QuizDisplayProps> = ({
  lobbyId,
  lobbyChat,
  profilePictures,
  gameType,
  gameState,
  serverNow,
  timeLimit,
  totalQuestions,
  handleLeave,
  host
}) => {
  useInitSound("Quiz");
  const phone = useIsPhone();

  const {
    hasPick,
    ownOption,
    answerRevealed,
    locked,
    view,
    inputsDisabled,
    applyOwnSelection
  } = useQuizRound(gameState, serverNow, timeLimit);
  // `unconfirmed`: the screen holds text the server has not stored, which Lock in would not lock.
  const renderActions = (unconfirmed: boolean) => (
    <RoundActions
      lobbyId={lobbyId}
      round={gameState.currentQuestion}
      isLastRound={gameState.currentQuestion === totalQuestions}
      view={view}
      hasAnswer={!unconfirmed && hasPick}
      locked={locked}
      onOwnSelection={applyOwnSelection}
    />
  );

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      {!phone && <CurrencyBar />}
      <div className="game-lobby-full">
        <div className="game-lobby-container">
          <div className="question-display-container">
            <LobbyDetails
              lobbyId={lobbyId}
              host={host}
              round={gameState.currentQuestion}
              rounds={totalQuestions}
              onLeft={handleLeave}
            />
            <ReportableQuestion
              lobbyId={lobbyId}
              gameType={gameType}
              gameState={gameState}
              totalQuestions={totalQuestions}
              ownOption={ownOption}
              onOwnSelection={applyOwnSelection}
              inputsDisabled={inputsDisabled}
              answerRevealed={answerRevealed}
              profilePictures={profilePictures}
              renderActions={renderActions}
            />
            <RoundTimer view={view} answerRevealed={answerRevealed} />
            {phone && <CurrencyBar />}
          </div>
          <GameChat
            lobbyId={lobbyId}
            chatMessages={lobbyChat}
            playerStates={gameState.playerStates}
            gameType={gameType}
            profilePictures={profilePictures}
          />
          <SoundPage />
        </div>
      </div>
    </motion.div>
  );
};

export default QuizDisplay;
