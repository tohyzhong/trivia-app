import React, { useState } from "react";

import "../../../styles/gamelobby.css";
import GameSettings from "./GameSettings";
import GameUsers from "./GameUsers";
import GameChat from "./GameChat";
import type { SettingsDraft } from "./useSettingsDraft";

import { useInitSound } from "../../../hooks/useInitSound";
import SoundPage from "../subcomponents/SoundPage";
import { motion } from "framer-motion";
import CurrencyBar from "../subcomponents/CurrencyBar";
import type {
  ChatMessage,
  GameSetting,
  MatchResult
} from "../../../types/lobby";
import { useSelector } from "react-redux";
import type { RootState } from "../../../redux/store";
import ResultsScreen from "../results/ResultsScreen";
import { useIsPhone } from "../../../hooks/useIsPhone";
import InviteCard from "./InviteCard";
import type { Fold } from "./FoldToggle";
import "../../../styles/phone-shell.css";

type Section = "players" | "settings";

/** On a phone one of the two sections is open; a wide screen shows both and folds neither. */
function useSections() {
  const phone = useIsPhone();
  const [open, setOpen] = useState<Section | null>("players");
  // Where a phone reads Leave (before the panels) and Ready and Start (after them).
  const [leaveSlot, setLeaveSlot] = useState<HTMLDivElement | null>(null);
  const [playSlot, setPlaySlot] = useState<HTMLDivElement | null>(null);
  const slots =
    phone && leaveSlot && playSlot
      ? { leave: leaveSlot, play: playSlot }
      : undefined;
  const foldOf = (section: Section): Fold | undefined =>
    phone
      ? {
          open: open === section,
          onToggle: () => setOpen(open === section ? null : section)
        }
      : undefined;
  // Folding the open section leaves the order alone.
  const playersFirst = phone && open !== "settings";
  return { phone, playersFirst, foldOf, slots, setLeaveSlot, setPlaySlot };
}

/** The top bar's title, and the place for the Leave button drawn beside it. */
const PhoneTop = ({ leaveRef }: { leaveRef: React.Ref<HTMLDivElement> }) => (
  <>
    <p className="phone-title">Lobby</p>
    <div className="game-lobby-buttons phone-leave" ref={leaveRef} />
  </>
);

/** A phone reads the lobby's name, and how to invite, above the players. */
const PhoneHeading = (props: {
  name: string;
  lobbyId: string;
  code?: string;
  solo: boolean;
}) => (
  <>
    <div className="lobby-name-row">
      <p>{props.name}</p>
    </div>
    {!props.solo && <InviteCard lobbyId={props.lobbyId} code={props.code} />}
  </>
);

interface GameLobbyProps {
  lobbyId: string;
  code?: string;
  lobbySettings: GameSetting;
  lobbyUsers: { [key: string]: { [key: string]: boolean | string } };
  joinRequests: { [key: string]: { [key: string]: boolean | string } };
  lobbyChat: ChatMessage[];
  profilePictures: { [username: string]: string };
  gameType: string;
  draft: SettingsDraft;
  handleLeave: () => void;
  host: string;
}

const WaitingLobby: React.FC<GameLobbyProps> = (props) => {
  const { phone, playersFirst, foldOf, slots, setLeaveSlot, setPlaySlot } =
    useSections();

  // Lobby details
  const {
    lobbyId,
    code,
    lobbySettings,
    lobbyUsers,
    joinRequests,
    lobbyChat,
    profilePictures,
    gameType,
    draft,
    handleLeave,
    host
  } = props;

  // The screen waits for the lobby's details.
  if (!(lobbyId && lobbySettings && lobbyUsers && lobbyChat)) return <></>;

  const sections = [
    <GameSettings
      key="settings"
      lobbyId={lobbyId}
      gameSettings={lobbySettings}
      host={host}
      gameType={gameType}
      draft={draft}
      fold={foldOf("settings")}
    />,
    <GameUsers
      key="users"
      lobbyId={lobbyId}
      code={code}
      usernames={lobbyUsers}
      profilePictures={profilePictures}
      joinRequests={joinRequests}
      gameType={gameType}
      draft={draft}
      handleLeave={handleLeave}
      host={host}
      fold={foldOf("players")}
      slots={slots}
      teams={lobbySettings.teams}
    />
  ];
  // The open section comes first.
  if (playersFirst) sections.reverse();

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <CurrencyBar />
      <div className="game-lobby-full">
        <div className="game-lobby-container">
          {phone && <PhoneTop leaveRef={setLeaveSlot} />}
          {playersFirst && (
            <PhoneHeading
              name={lobbySettings.name}
              lobbyId={lobbyId}
              code={code}
              solo={gameType.includes("solo")}
            />
          )}
          {sections}
          {phone && <div className="game-lobby-buttons" ref={setPlaySlot} />}
          <GameChat
            lobbyId={lobbyId}
            chatMessages={lobbyChat}
            profilePictures={profilePictures}
            players={lobbyUsers}
          />
        </div>

        <SoundPage />
      </div>
    </motion.div>
  );
};

/** A lobby waiting for a match: after one, its results until the player goes back to it. */
const GameLobby: React.FC<
  GameLobbyProps & {
    lastMatch?: Record<string, MatchResult>;
    onCloseResults: () => void;
  }
> = ({ lastMatch, onCloseResults, ...props }) => {
  useInitSound("Lobby");
  const me = useSelector((state: RootState) => state.user.username);

  // Only the players of the match are shown how it went.
  if (!lastMatch?.[me]) return <WaitingLobby {...props} />;
  return (
    <ResultsScreen
      lobbyId={props.lobbyId}
      gameType={props.gameType}
      host={props.host}
      results={lastMatch}
      lobbyUsers={props.lobbyUsers}
      lobbyChat={props.lobbyChat}
      profilePictures={props.profilePictures}
      draft={props.draft}
      handleLeave={props.handleLeave}
      onClose={onCloseResults}
    />
  );
};

export default GameLobby;
