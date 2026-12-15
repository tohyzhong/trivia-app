import React, { useCallback, useEffect, useState } from "react";
import GameChat from "../gamelobby/GameChat";
import GameLoading from "../gamelobby/GameLoading";
import Classic from "./Classic";
import Knowledge from "./Knowledge";
import { useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { RootState } from "../../../redux/store";
import { motion } from "motion/react";

import { useInitSound } from "../../../hooks/useInitSound";
import { playClickSound } from "../../../utils/soundManager";
import { IoClose, IoSettingsOutline } from "react-icons/io5";
import SoundSettings from "../subcomponents/SoundSettings";
import CurrencyBar from "../subcomponents/CurrencyBar";
import { useSocket } from "../../../context/SocketContext";
import { useRoundClock } from "../../../hooks/useRoundClock";
import RoundActions from "./RoundActions";
import { ownCutoff, roundView } from "./roundView";

interface ChatMessage {
  sender: string;
  message: string;
}

// The answer key and explanation are only sent once the round is revealed.
interface ClassicQuestion {
  question: string;
  options: string[];
  correctOption?: number;
  explanation?: string;
  difficulty: number;
  category: string;
}

interface KnowledgeQuestion {
  question: string;
  correctOption?: string;
  difficulty: number;
}

type QuizQuestion = ClassicQuestion | KnowledgeQuestion;

export interface PlayerState {
  score: number;
  answerHistory: { [questionNum: number]: string };
  ready?: boolean;
  absent?: boolean;
  // Add Time bought for this round, in ms (0 or 5000); it moves only this player's own cutoff.
  extraMs?: number;
  selectedOption?: number;
  correctScore?: number;
  streakBonus?: number;
  submitted?: boolean;
}

// The player's own pick for a round: the only pick the server sends before the reveal.
export interface OwnSelection {
  round: number;
  option: number | string | null;
  at: string | null;
  locked: boolean;
  // The server's write counter when it stored this: a higher one is the newer, which `at` cannot tell for a lock and an unlock.
  seq: number | null;
}

// A confirmation without a counter counts as the oldest.
const sequence = (selection: OwnSelection) => selection.seq ?? -Infinity;

// The confirmation of a pick can arrive by socket and by HTTP response in either order: within a
// round the one the server wrote last wins, whichever arrived last.
const newestPick = (current: OwnSelection | null, next: OwnSelection) =>
  !current ||
  next.round !== current.round ||
  sequence(next) >= sequence(current)
    ? next
    : current;

interface GameState {
  currentQuestion: number;
  questionIds: string[];
  question: QuizQuestion;
  playerStates: Record<string, PlayerState>;
  answerRevealed: boolean;
  lastUpdate: Date;
  team?: React.ComponentProps<typeof Classic>["teamStates"];
  // The server's schedule for the round: the base cutoff, the end of the intermission, and how
  // many players have locked in.
  deadlineAt?: string;
  intermissionEnd?: string | null;
  lockedCount?: number;
  ownSelection?: OwnSelection;
}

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
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const [loading, setLoading] = useState<boolean>(true);

  // The pick and whether it is locked in come from the server's own-selection message.
  const socket = useSocket();
  const [ownSelection, setOwnSelection] = useState<OwnSelection | null>(
    gameState.ownSelection ?? null
  );
  const applyOwnSelection = useCallback(
    (next: OwnSelection) =>
      setOwnSelection((current) => newestPick(current, next)),
    []
  );
  useEffect(() => {
    socket?.on("ownSelection", applyOwnSelection);
    return () => {
      socket?.off("ownSelection", applyOwnSelection);
    };
  }, [socket, applyOwnSelection]);
  const ownOption =
    ownSelection?.round === gameState.currentQuestion
      ? ownSelection.option
      : null;
  const answerRevealed = gameState.answerRevealed ?? false;
  const locked =
    ownSelection?.round === gameState.currentQuestion && ownSelection.locked;

  // The server closes and opens every round: the screen only shows the time it published.
  const now = useRoundClock(
    socket,
    serverNow,
    answerRevealed ? null : ownCutoff(gameState, loggedInUser, timeLimit)
  );
  const view = roundView(gameState, now, loggedInUser, timeLimit);
  const inputsDisabled = answerRevealed || locked || view.timeUp;
  // `unconfirmed`: the screen holds text the server has not stored, which Lock in would not lock.
  const renderActions = (unconfirmed: boolean) => (
    <RoundActions
      lobbyId={lobbyId}
      round={gameState.currentQuestion}
      isLastRound={gameState.currentQuestion === totalQuestions}
      view={view}
      hasAnswer={
        !unconfirmed &&
        ownOption !== null &&
        ownOption !== 0 &&
        ownOption !== ""
      }
      locked={locked}
      onOwnSelection={applyOwnSelection}
    />
  );

  // Leaving Lobby
  const navigate = useNavigate();
  const handleLeaveLocal = async () => {
    playClickSound();
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/lobby/leave/${lobbyId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ player: loggedInUser })
        }
      );

      if (response.ok) {
        handleLeave();
      } else {
        throw new Error();
      }
    } catch (error) {
      console.error(error);
      navigate("/", {
        state: {
          errorMessage:
            "Error loading lobby. A report has been sent to the admins"
        }
      });
    }
  };

  useEffect(() => {
    if (gameState) {
      setLoading(false);
    }
  }, [gameState]);

  return loading ? (
    <GameLoading />
  ) : (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div className="game-lobby-full">
        <div className="game-lobby-container">
          <div className="question-display-container">
            <div className="question-display-lobby-details">
              <button className="leave-button" onClick={handleLeaveLocal}>
                Leave
              </button>
              <p>Lobby ID: {lobbyId}</p>
              <p>Host: {host}</p>
            </div>
            {gameState.question ? (
              gameType.includes("classic") ? (
                <Classic
                  lobbyId={lobbyId}
                  currentQuestion={gameState.currentQuestion}
                  totalQuestions={totalQuestions}
                  classicQuestion={gameState.question as ClassicQuestion}
                  optionSelected={typeof ownOption === "number" ? ownOption : 0}
                  onOwnSelection={applyOwnSelection}
                  inputsDisabled={inputsDisabled}
                  answerRevealed={answerRevealed}
                  playerStates={gameState.playerStates}
                  teamStates={gameState.team}
                  profilePictures={profilePictures}
                  renderActions={renderActions}
                />
              ) : (
                <Knowledge
                  lobbyId={lobbyId}
                  currentQuestion={gameState.currentQuestion}
                  totalQuestions={totalQuestions}
                  knowledgeQuestion={gameState.question as KnowledgeQuestion}
                  optionSelected={
                    typeof ownOption === "string" ? ownOption : ""
                  }
                  onOwnSelection={applyOwnSelection}
                  inputsDisabled={inputsDisabled}
                  answerRevealed={answerRevealed}
                  playerStates={gameState.playerStates}
                  teamStates={gameState.team}
                  profilePictures={profilePictures}
                  renderActions={renderActions}
                />
              )
            ) : (
              <GameLoading />
            )}
            <div className="question-timer-container">
              <div className="question-timer-border">
                <motion.div
                  key={`timer-${answerRevealed}`}
                  className="question-timer"
                  style={{ width: `${view.barPercent}%` }}
                />
                <div className="numeric-timer">
                  {(view.timeLeftMs / 1000).toFixed(1)}s
                </div>
              </div>
            </div>
            {view.waitingOn && (
              <p className="round-waiting">
                <span role="status">
                  Time's up: waiting for {view.waitingOn.count} other player
                  {view.waitingOn.count === 1 ? "" : "s"} using Add Time
                </span>{" "}
                <span>({view.waitingOn.secondsLeft}s)</span>
              </p>
            )}
          </div>
          <GameChat
            lobbyId={lobbyId}
            chatMessages={lobbyChat}
            playerStates={gameState.playerStates}
            gameType={gameType}
            profilePictures={profilePictures}
          />
          <IoSettingsOutline
            onClick={() => {
              playClickSound();
              setIsSoundPopupOpen(true);
            }}
            className="sound-settings-icon"
          />
          <p className="hover-text-2 sound-settings-icon-text">Game Settings</p>

          {isSoundPopupOpen && (
            <div className="sound-settings-popup">
              <IoClose
                className="submode-select-close"
                onClick={() => {
                  playClickSound();
                  setIsSoundPopupOpen(false);
                }}
              />
              <SoundSettings />
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default QuizDisplay;
