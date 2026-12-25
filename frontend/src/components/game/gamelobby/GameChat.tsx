import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import ReportUser from "./ReportUser";
import { useVisibleText } from "../../../hooks/useVisibleText";
import type {
  Averages,
  ChatMessage,
  PlayerState,
  Squads
} from "../../../types/lobby";
import ScoreSummary from "./ScoreSummary";
import type { Members } from "../../cosmetics/badge";
import ChatLine from "./ChatLine";
import ChatEntry from "./ChatEntry";
import { useChatScroll } from "./useChatScroll";
import { useIsPhone } from "../../../hooks/useIsPhone";
import PhoneSheet from "./PhoneSheet";
import { useChatChannels } from "./useChatChannels";
import ChatTabs from "./ChatTabs";
import { useIsGuest } from "../../../hooks/useIsGuest";

interface GameChatProps {
  lobbyId: string;
  chatMessages: ChatMessage[];
  playerStates?: { [username: string]: PlayerState };
  gameType?: string;
  profilePictures?: { [username: string]: string };
  players?: Members;
  quickDraw?: boolean;
  /** The two teams of a teams match. */
  squads?: Squads;
  /** Each team's settled average, once the match is over. */
  averages?: Averages;
  /** The reader's team chat, while a teams match runs. */
  teamMessages?: ChatMessage[] | null;
  maxLives?: number;
  /** How far each player is with the open round, where the mode says. */
  progress?: { [username: string]: string };
}

interface Panels {
  scores: React.ReactNode;
  chat: React.ReactNode;
  unread: number;
  isGuest: boolean;
}

/** The scores of a match and the chat, which takes an account. */
const panelsFor = ({ scores, chat, unread, isGuest }: Panels) => [
  ...(scores ? [{ id: "scores", label: "Scores", content: scores }] : []),
  ...(isGuest ? [] : [{ id: "chat", label: "Chat", unread, content: chat }])
];

const GameChat: React.FC<GameChatProps> = (props) => {
  const { lobbyId, chatMessages, playerStates, gameType, profilePictures } =
    props;
  const visibleText = useVisibleText();
  const isGuest = useIsGuest();
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const [reported, setReported] = useState<string | null>(null);
  const phone = useIsPhone();
  const [sheet, setSheet] = useState<string | null>(null);
  const channels = useChatChannels(
    chatMessages ?? [],
    { squads: props.squads, messages: props.teamMessages },
    loggedInUser,
    // A wide screen always shows the chat.
    !phone || sheet === "chat"
  );
  const { listRef, noteScroll, followNext } = useChatScroll(channels.lines);
  const unread = channels.unread.all + channels.unread.team;

  const scores = playerStates && (
    <ScoreSummary
      playerStates={playerStates}
      gameType={gameType}
      profilePictures={profilePictures}
      players={props.players}
      quickDraw={props.quickDraw}
      squads={props.squads}
      averages={props.averages}
      maxLives={props.maxLives}
      progress={props.progress}
      onReport={setReported}
    />
  );
  const chat = (
    <div
      className="game-lobby-chat-container"
      // On a phone the sheet sizes the chat.
      style={phone ? undefined : { height: playerStates ? "50%" : "100%" }}
    >
      {channels.tabbed && <ChatTabs {...channels} />}
      <div
        className="game-lobby-chat-messages"
        ref={listRef}
        onScroll={noteScroll}
        // A keyboard or switch user can scroll the sheet's list.
        tabIndex={phone ? 0 : undefined}
      >
        {channels.lines.map((msg, index) => (
          <ChatLine
            key={msg.sender + index}
            msg={msg}
            isOwnMessage={msg.sender === loggedInUser}
            picture={profilePictures?.[msg.sender]}
            text={visibleText(String(msg.message ?? ""))}
          />
        ))}
      </div>
      <ChatEntry
        lobbyId={lobbyId}
        onSent={followNext}
        team={channels.channel === "team"}
      />
    </div>
  );

  const panels = panelsFor({ scores, chat, unread, isGuest });
  if (panels.length === 0) return null;

  return (
    <div className="stats-chat-container">
      {reported !== null && (
        <ReportUser
          username={reported}
          setActive={() => setReported(null)}
          lobbyId={lobbyId}
        />
      )}

      <PhoneSheet
        phone={phone}
        open={sheet}
        onOpen={setSheet}
        panels={panels}
      />
    </div>
  );
};

export default GameChat;
