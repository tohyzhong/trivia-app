import React from "react";
import GameChat from "../gamelobby/GameChat";
import { motion } from "framer-motion";

import { useInitSound } from "../../../hooks/useInitSound";
import SoundPage from "../subcomponents/SoundPage";
import CurrencyBar from "../subcomponents/CurrencyBar";
import LobbyDetails from "./LobbyDetails";
import ReportableQuestion from "./ReportableQuestion";
import RoundTimer from "./RoundTimer";
import { twentyqProgress } from "./twentyqProgress";
import { useRoundControls } from "./useRoundControls";
import type { ChatMessage, GameState, Ruleset } from "../../../types/lobby";
import { isCrowd } from "../gamelobby/gameRules";
import { useIsPhone } from "../../../hooks/useIsPhone";
import "../../../styles/phone.css";
import "../../../styles/phone-shell.css";
import "../../../styles/phone-quiz.css";

/** Each mode names its own rounds. */
const unitOf = (ruleset?: Ruleset) => {
  if (ruleset === "twentyq") return "Round";
  return isCrowd(ruleset) ? "Prompt" : "Question";
};
import type { Members } from "../../cosmetics/badge";

const FADE = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
  transition: { duration: 0.3 }
};

interface QuizDisplayProps {
  lobbyId: string;
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  /** The lobby's members, for what each one wears. */
  players?: Members;
  gameType: string;
  gameState: GameState;
  serverNow: Date;
  timeLimit: number;
  totalQuestions: number;
  ruleset?: Ruleset;
  handleLeave: () => void;
  host: string;
  /** The lives each player started with, in a Last Meme Standing match. */
  maxLives?: number;
}

/** The coin and power-up bar: above the screen on a wide one, below the question on a phone. */
const PlacedBar: React.FC<{
  wide?: boolean;
  refusal: (name: string) => string | undefined;
}> = ({ wide, refusal }) =>
  useIsPhone() === Boolean(wide) ? null : <CurrencyBar refusal={refusal} />;

/**
 * The quiz and the players beside it. The mark says the question is open, which stops the
 * sudden cosmetic effects here and every one inside the question card.
 */
const Columns: React.FC<{
  questionOpen: boolean;
  children: React.ReactNode;
}> = ({ questionOpen, children }) => (
  <div className="game-lobby-full">
    <div
      className="game-lobby-container"
      data-question-open={questionOpen || undefined}
    >
      {children}
    </div>
  </div>
);

/** The bar of PlacedBar: above the screen on a wide one, below the question on a phone. */
const QuizChat: React.FC<{
  lobbyId: string;
  lobbyChat: ChatMessage[];
  gameState: GameState;
  gameType: string;
  profilePictures?: { [username: string]: string };
  /** The lobby's members, for what each one wears. */
  players?: Members;
  quickDraw: boolean;
  maxLives?: number;
  progress?: { [username: string]: string };
}> = ({
  lobbyId,
  lobbyChat,
  gameState,
  gameType,
  profilePictures,
  players,
  quickDraw,
  maxLives,
  progress
}) => (
  <GameChat
    lobbyId={lobbyId}
    chatMessages={lobbyChat}
    playerStates={gameState.playerStates}
    gameType={gameType}
    profilePictures={profilePictures}
    players={players}
    quickDraw={quickDraw}
    squads={gameState.squads}
    teamMessages={gameState.squadChat}
    maxLives={maxLives}
    progress={progress}
  />
);

const QuizDisplay: React.FC<QuizDisplayProps> = ({
  lobbyId,
  lobbyChat,
  profilePictures,
  players,
  gameType,
  gameState,
  serverNow,
  timeLimit,
  totalQuestions,
  ruleset,
  handleLeave,
  host,
  maxLives
}) => {
  useInitSound("Quiz");
  const unit = unitOf(ruleset);
  const round = useRoundControls({
    lobbyId,
    gameState,
    serverNow,
    timeLimit,
    totalQuestions,
    unit,
    maxLives
  });
  // The server sends a reading time in Quick Draw matches only.
  const quickDraw = round.view.readingMs !== undefined;

  return (
    <motion.div {...FADE}>
      <PlacedBar wide refusal={round.refusal} />
      <Columns questionOpen={!round.answerRevealed}>
        <div className="question-display-container">
          <LobbyDetails
            lobbyId={lobbyId}
            host={host}
            round={gameState.currentQuestion}
            rounds={totalQuestions}
            onLeft={handleLeave}
            quickDraw={quickDraw}
            unit={unit}
          />
          <ReportableQuestion
            lobbyId={lobbyId}
            gameType={gameType}
            gameState={gameState}
            ruleset={ruleset}
            totalQuestions={totalQuestions}
            ownOption={round.ownOption}
            ownGuesses={round.ownGuesses}
            onOwnSelection={round.applyOwnSelection}
            inputsDisabled={round.inputsDisabled}
            answerRevealed={round.answerRevealed}
            profilePictures={profilePictures}
            renderActions={round.renderActions}
          />
          <RoundTimer view={round.view} answerRevealed={round.answerRevealed} />
          <PlacedBar refusal={round.refusal} />
        </div>
        <QuizChat
          lobbyId={lobbyId}
          lobbyChat={lobbyChat}
          gameState={gameState}
          gameType={gameType}
          profilePictures={profilePictures}
          players={players}
          quickDraw={quickDraw}
          maxLives={maxLives}
          progress={twentyqProgress(gameState)}
        />
        <SoundPage />
      </Columns>
    </motion.div>
  );
};

export default QuizDisplay;
