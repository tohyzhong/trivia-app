import React, { useCallback, useEffect, useRef, useState } from "react";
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
  seq: number | null;
  locked: boolean;
}

// The server's commit order of the picks; a pick without one counts as the oldest.
const pickOrder = (selection: OwnSelection) => selection.seq ?? -Infinity;

// The confirmation of a pick can arrive by socket and by HTTP response in either order: within a
// round the pick the server stored last wins, whichever arrived last.
const newestPick = (current: OwnSelection | null, next: OwnSelection) =>
  !current ||
  next.round !== current.round ||
  pickOrder(next) >= pickOrder(current)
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
  countdownStarted?: boolean;
  countdownStartTime?: Date;
  ownSelection?: OwnSelection;
}

interface QuizDisplayProps {
  lobbyId: string;
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  gameType: string;
  gameState: GameState;
  serverTimeNow: Date;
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
  serverTimeNow,
  timeLimit,
  totalQuestions,
  handleLeave,
  host
}) => {
  useInitSound("Quiz");
  const [isSoundPopupOpen, setIsSoundPopupOpen] = useState<boolean>(false);

  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const [loading, setLoading] = useState<boolean>(true);
  const timesUpCalledRef = useRef(false);

  // Option selection states: the pick comes from the server's own-selection message, the
  // submitted flag from the shared game state.
  const username = useSelector((state: RootState) => state.user.username);
  const playerState = username ? gameState.playerStates[username] : null;
  const submitted = playerState?.submitted ?? false;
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
  let answerRevealed = gameState.answerRevealed ?? false;

  // Question time states
  const [timeLeft, setTimeLeft] = useState(timeLimit);
  useEffect(() => {
    if (!answerRevealed && gameState && serverTimeNow && gameState.lastUpdate) {
      const getSecondsDifference = (date1: Date, date2: Date) => {
        return (date1.getTime() - date2.getTime()) / 1000;
      };

      const calculatedTimeLeft = Math.max(
        timeLimit -
          getSecondsDifference(
            new Date(serverTimeNow),
            new Date(gameState.lastUpdate)
          ),
        0
      );

      setTimeLeft(calculatedTimeLeft);
    }
  }, [gameState.currentQuestion, answerRevealed, serverTimeNow]);

  const [displayTime, setDisplayTime] = useState(timeLeft.toFixed(1));
  const [barWidthPercent, setBarWidthPercent] = useState(100);

  useEffect(() => {
    let animationFrameId: number;
    let startTimestamp: number | null = null;
    const startTime = timeLeft;

    if (answerRevealed) {
      setDisplayTime("0");
      setBarWidthPercent(0);
      return;
    }

    const step = (timestamp: number) => {
      if (!startTimestamp) startTimestamp = timestamp;
      const elapsed = (timestamp - startTimestamp) / 1000;
      const remainingTime = Math.max(startTime - elapsed, 0);

      setDisplayTime(remainingTime.toFixed(1));
      setBarWidthPercent((remainingTime / timeLimit) * 100);

      if (remainingTime > 0) {
        animationFrameId = requestAnimationFrame(step);
      } else if (!timesUpCalledRef.current) {
        handleTimesUp();
      }
    };

    animationFrameId = requestAnimationFrame(step);

    return () => cancelAnimationFrame(animationFrameId);
  }, [timeLeft, answerRevealed]);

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

  useEffect(() => {
    timesUpCalledRef.current = false;
  }, [gameState.currentQuestion]);

  const handleTimesUp = async () => {
    if (timesUpCalledRef.current || !gameState || gameState.answerRevealed)
      return;

    timesUpCalledRef.current = true;

    await fetch(
      `${import.meta.env.VITE_API_URL}/api/lobby/revealanswer/${lobbyId}`,
      {
        method: "GET",
        headers: { "Content-Type": "application/json" },
        credentials: "include"
      }
    );
  };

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
                  submitted={submitted || answerRevealed}
                  answerRevealed={answerRevealed}
                  playerStates={gameState.playerStates}
                  teamStates={gameState.team}
                  profilePictures={profilePictures}
                  serverTimeNow={serverTimeNow}
                  readyCountdown={{
                    countdownStarted: gameState.countdownStarted,
                    countdownStartTime: gameState.countdownStartTime
                  }}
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
                  submitted={submitted || answerRevealed}
                  answerRevealed={answerRevealed}
                  playerStates={gameState.playerStates}
                  teamStates={gameState.team}
                  profilePictures={profilePictures}
                  serverTimeNow={serverTimeNow}
                  readyCountdown={{
                    countdownStarted: gameState.countdownStarted,
                    countdownStartTime: gameState.countdownStartTime
                  }}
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
                  style={{ width: `${barWidthPercent}%` }}
                />
                <div className="numeric-timer">{displayTime}s</div>
              </div>
            </div>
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
