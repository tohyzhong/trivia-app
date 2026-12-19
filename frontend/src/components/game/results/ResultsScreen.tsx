import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { motion } from "framer-motion";
import type { RootState } from "../../../redux/store";
import { setError } from "../../../redux/errorSlice";
import { api, failureOf } from "../../../utils/api";
import { playClickSound } from "../../../utils/soundManager";
import { useBusy } from "../../../hooks/useBusy";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { useLeaveLobby } from "../../../hooks/useLeaveLobby";
import type {
  ChatMessage,
  MatchResult,
  PlayerState
} from "../../../types/lobby";
import ActionButton from "../../ActionButton";
import GameChat from "../gamelobby/GameChat";
import CurrencyBar from "../subcomponents/CurrencyBar";
import SoundPage from "../subcomponents/SoundPage";
import ShareDialog from "./ShareDialog";
import Standings from "./Standings";
import "./ResultsScreen.css";

const MODE_NAMES: Record<string, string> = {
  solo: "Solo",
  coop: "Co-op",
  versus: "Versus"
};

const SQUARES: Record<string, string> = { right: "🟩", wrong: "🟥" };

/** A mode with no name of its own shows as the server sent it. */
const modeName = (gameType: string) => {
  const mode = gameType.split("-")[0];
  return MODE_NAMES[mode] ?? mode;
};

/** The card a player sends on: how each round went, and nothing that was asked or answered. */
const shareText = (mode: string, { accuracy, rounds }: MatchResult) =>
  `The Rizz Quiz - ${mode} - ${accuracy.correct}/${accuracy.played} - ${rounds
    .map((mark) => SQUARES[mark] ?? "⬜")
    .join("")}`;

type Users = Record<string, Record<string, boolean | string>>;

/** The finished match as the Score Summary reads a running one. */
const summaryStates = (
  results: Record<string, MatchResult>,
  users: Users
): Record<string, PlayerState> =>
  Object.fromEntries(
    Object.entries(results).map(([name, { score, rounds }]) => [
      name,
      {
        score,
        ready: Boolean(users[name]?.ready),
        absent: !users[name],
        answerHistory: Object.fromEntries(
          rounds.map((mark, i) => [i + 1, mark === "right" ? "correct" : mark])
        )
      }
    ])
  );

interface ResultsScreenProps {
  lobbyId: string;
  gameType: string;
  host: string;
  results: Record<string, MatchResult>;
  lobbyUsers: Users;
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  handleLeave: () => void;
  /** Shows the waiting lobby instead. */
  onClose: () => void;
}

/** The three buttons under the results, and the card Share opens. */
const ResultActions: React.FC<ResultsScreenProps> = ({
  lobbyId,
  gameType,
  results,
  lobbyUsers,
  onClose
}) => {
  const me = useSelector((state: RootState) => state.user.username);
  const dispatch = useDispatch();
  const { busy, run } = useBusy();
  const [shared, setShared] = useState<{
    text: string;
    copied: boolean;
  } | null>(null);
  const mode = gameType.split("-")[0];

  const playAgain = () => {
    playClickSound();
    return run(async () => {
      try {
        // The route toggles, so a player who is already ready is left alone.
        if (!lobbyUsers[me]?.ready) {
          await api(`/api/lobby/ready/${lobbyId}`, { method: "POST" });
        }
        // A solo match starts here and takes the screen with it. Closing as well could land
        // after that start and hide the replay's results.
        if (mode === "solo") {
          await api(`/api/lobby/startlobby/${lobbyId}`, { method: "POST" });
        } else {
          onClose();
        }
      } catch (error) {
        dispatch(
          setError({
            errorMessage: failureOf(error, "Unable to play again."),
            success: false
          })
        );
      }
    });
  };

  const share = async () => {
    playClickSound();
    const text = shareText(modeName(gameType), results[me]);
    try {
      await navigator.clipboard.writeText(text);
      setShared({ text, copied: true });
    } catch {
      setShared({ text, copied: false });
    }
  };

  return (
    <div className="results-actions">
      <ActionButton variant="success" busy={busy} onClick={playAgain}>
        Play again
      </ActionButton>
      <ActionButton variant="primary" onClick={onClose}>
        Back to lobby
      </ActionButton>
      <ActionButton variant="plain" className="results-share" onClick={share}>
        Share
      </ActionButton>
      {shared && <ShareDialog {...shared} onClose={() => setShared(null)} />}
    </div>
  );
};

/** What the lobby shows its players after a match, until they go back to it. */
const ResultsScreen: React.FC<ResultsScreenProps> = (props) => {
  const { lobbyId, gameType, host, results, profilePictures } = props;
  const phone = useIsPhone();
  const leave = useLeaveLobby(lobbyId, props.handleLeave);
  const { run } = useBusy();

  // The screen took the question's place. Tab would go on from where the question's controls were
  // and reach the menu last, so it starts again at the top bar.
  useEffect(() => {
    if (phone && document.activeElement === document.body) {
      document.querySelector<HTMLElement>("nav.navbar")?.focus();
    }
  }, [phone]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3 }}
    >
      {!phone && <CurrencyBar />}
      <div className="game-lobby-full">
        <div className="game-lobby-container">
          <div className="results">
            <div className="question-display-lobby-details">
              {phone && <h1 className="phone-title">Results</h1>}
              <button className="leave-button" onClick={() => run(leave)}>
                Leave
              </button>
              {!phone && (
                <>
                  <p>Lobby ID: {lobbyId}</p>
                  <p>Host: {host}</p>
                </>
              )}
            </div>
            <div className="results-card">
              {!phone && <h2>Results · {modeName(gameType)}</h2>}
              <Standings results={results} profilePictures={profilePictures} />
              <ResultActions {...props} />
            </div>
          </div>
          {!phone && (
            <GameChat
              lobbyId={lobbyId}
              chatMessages={props.lobbyChat}
              playerStates={summaryStates(results, props.lobbyUsers)}
              gameType={gameType}
              profilePictures={profilePictures}
            />
          )}
          <SoundPage />
        </div>
      </div>
    </motion.div>
  );
};

export default ResultsScreen;
