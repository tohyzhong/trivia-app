import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import type { RootState } from "../../../redux/store";
import { playClickSound } from "../../../utils/soundManager";
import { useIsPhone } from "../../../hooks/useIsPhone";
import { useIsGuest } from "../../../hooks/useIsGuest";
import type {
  ChatMessage,
  MatchResult,
  PlayerState
} from "../../../types/lobby";
import ActionButton from "../../ActionButton";
import GameChat from "../gamelobby/GameChat";
import UnsavedSettingsDialog from "../gamelobby/UnsavedSettingsDialog";
import { useLobbyActions } from "../gamelobby/useLobbyActions";
import type { SettingsDraft } from "../gamelobby/useSettingsDraft";
import { useStartCheck } from "../gamelobby/useStartCheck";
import CurrencyBar from "../subcomponents/CurrencyBar";
import SoundPage from "../subcomponents/SoundPage";
import ShareDialog from "./ShareDialog";
import Standings from "./Standings";
import XpSummary from "./XpSummary";
import { averagesFrom, squadsFrom, teamVerdict } from "../gamelobby/teams";
import "../../../styles/teams.css";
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

// A click that opens a link in another tab or window, or downloads it.
const opensElsewhere = (event: React.MouseEvent) =>
  event.button !== 0 ||
  event.metaKey ||
  event.ctrlKey ||
  event.shiftKey ||
  event.altKey;

interface ResultsScreenProps {
  lobbyId: string;
  gameType: string;
  host: string;
  results: Record<string, MatchResult>;
  lobbyUsers: Users;
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  draft: SettingsDraft;
  handleLeave: () => void;
  /** Shows the waiting lobby instead. */
  onClose: () => void;
}

/**
 * Play again and Leave, through the lobby's own actions: one request at a time for both, and a
 * match starts only by way of the start check.
 */
const useResultRequests = ({
  lobbyId,
  gameType,
  lobbyUsers,
  draft,
  handleLeave,
  onClose
}: ResultsScreenProps) => {
  const me = useSelector((state: RootState) => state.user.username);
  const actions = useLobbyActions(lobbyId, gameType, handleLeave);
  const navigate = useNavigate();
  // The route toggles, so a player who is already ready is left alone.
  const ready = Boolean(lobbyUsers[me]?.ready);
  const check = useStartCheck({
    lobbyId,
    gameType,
    draft,
    busy: actions.busy,
    start: (before) =>
      actions.start(
        async () =>
          (ready || (await actions.readyUp())) && (!before || (await before()))
      )
  });

  const playAgain = () => {
    // A solo match starts here and takes the screen with it. Closing as well could land after
    // that start and hide the replay's results.
    if (gameType.startsWith("solo")) return check.onStart();
    if (!ready) return actions.readyThen(onClose);
    playClickSound();
    onClose();
  };

  return {
    busy: actions.busy,
    leave: actions.leave,
    // Left first, as by Leave: a lobby nobody can return to would stay behind.
    signUp: () => actions.leaveThen(() => navigate("/auth/signup")),
    question: check.question,
    playAgain
  };
};

/** The three buttons under the results, and the card Share opens. */
const ResultActions: React.FC<
  ResultsScreenProps & { busy: boolean; onPlayAgain: () => void }
> = ({ gameType, results, onClose, busy, onPlayAgain }) => {
  const me = useSelector((state: RootState) => state.user.username);
  const [shared, setShared] = useState<{
    text: string;
    copied: boolean;
  } | null>(null);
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
      <ActionButton variant="success" busy={busy} onClick={onPlayAgain}>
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

/** The way back to the game for a guest whose scores would be kept from now on. */
const SignupOffer: React.FC<{ onSignUp: () => void }> = ({ onSignUp }) => (
  <Link
    className="action-button primary results-signup"
    to="/auth/signup"
    onClick={(event) => {
      if (opensElsewhere(event)) return;
      event.preventDefault();
      onSignUp();
    }}
  >
    Sign up to keep your scores from now on
  </Link>
);

/** The card of the finished match: its verdict, the standings, the XP it paid and the actions. */
const ResultsCard: React.FC<
  ResultsScreenProps & {
    verdict?: string;
    xp?: import("../../../types/lobby").MatchXp;
    guest: boolean;
    busy: boolean;
    onPlayAgain: () => void;
    onSignUp: () => void;
  }
> = (props) => {
  const { verdict, xp, guest, busy, onPlayAgain, onSignUp, ...rest } = props;
  return (
    <div className="results-card">
      {!useIsPhone() && <h2>Results · {modeName(rest.gameType)}</h2>}
      {verdict && <p className="results-teams">{verdict}</p>}
      <Standings
        results={rest.results}
        profilePictures={rest.profilePictures}
        members={rest.lobbyUsers}
      />
      {xp && <XpSummary xp={xp} />}
      {guest && <SignupOffer onSignUp={onSignUp} />}
      <ResultActions {...rest} busy={busy} onPlayAgain={onPlayAgain} />
    </div>
  );
};
/** What the lobby shows its players after a match, until they go back to it. */
const ResultsScreen: React.FC<ResultsScreenProps> = (props) => {
  const { lobbyId, gameType, host, results, profilePictures } = props;
  const phone = useIsPhone();
  const guest = useIsGuest();
  const requests = useResultRequests(props);
  const verdict = teamVerdict(results);
  const me = useSelector((state: RootState) => state.user.username);
  const xp = results[me]?.xp;

  // The screen took the question's place. Tab would go on from where the question's controls were
  // and reach the menu last, so it starts again at the top bar. Only as the results appear: a
  // screen turned later leaves the focus where the player has it.
  const [openedOnPhone] = useState(phone);
  useEffect(() => {
    if (openedOnPhone && document.activeElement === document.body) {
      document.querySelector<HTMLElement>("nav.navbar")?.focus();
    }
  }, [openedOnPhone]);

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
              <button className="leave-button" onClick={requests.leave}>
                Leave
              </button>
              {!phone && (
                <>
                  <p>Lobby ID: {lobbyId}</p>
                  <p>Host: {host}</p>
                </>
              )}
            </div>
            <ResultsCard
              {...props}
              verdict={verdict}
              xp={xp}
              guest={guest}
              busy={requests.busy}
              onPlayAgain={requests.playAgain}
              onSignUp={requests.signUp}
            />
          </div>
          {!phone && (
            <GameChat
              lobbyId={lobbyId}
              chatMessages={props.lobbyChat}
              playerStates={summaryStates(results, props.lobbyUsers)}
              gameType={gameType}
              profilePictures={profilePictures}
              players={props.lobbyUsers}
              squads={squadsFrom(results)}
              averages={averagesFrom(results)}
            />
          )}
          <SoundPage />
          {requests.question && (
            <UnsavedSettingsDialog {...requests.question} />
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default ResultsScreen;
