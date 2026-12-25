import React, { useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import ReportUser from "./ReportUser";
import { useVisibleText } from "../../../hooks/useVisibleText";
import type { ChatMessage, PlayerState } from "../../../types/lobby";
import ScoreSummary from "./ScoreSummary";
import ChatLine from "./ChatLine";
import ChatEntry from "./ChatEntry";
import { useChatScroll } from "./useChatScroll";
import { useIsPhone } from "../../../hooks/useIsPhone";
import PhoneSheet from "./PhoneSheet";
import { useUnreadChat } from "./useUnreadChat";
import { useIsGuest } from "../../../hooks/useIsGuest";

interface GameChatProps {
  lobbyId: string;
  chatMessages: ChatMessage[];
  playerStates?: { [username: string]: PlayerState };
  gameType?: string;
  profilePictures?: { [username: string]: string };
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
  const { listRef, noteScroll, followNext } = useChatScroll(chatMessages);
  const [reported, setReported] = useState<string | null>(null);
  const phone = useIsPhone();
  const [sheet, setSheet] = useState<string | null>(null);
  const unread = useUnreadChat(
    chatMessages ?? [],
    loggedInUser,
    // A wide screen always shows the chat.
    !phone || sheet === "chat"
  );

  const scores = playerStates && (
    <ScoreSummary
      playerStates={playerStates}
      gameType={gameType}
      profilePictures={profilePictures}
      onReport={setReported}
    />
  );
  const chat = (
    <div
      className="game-lobby-chat-container"
      // On a phone the sheet sizes the chat.
      style={phone ? undefined : { height: playerStates ? "50%" : "100%" }}
    >
      <div
        className="game-lobby-chat-messages"
        ref={listRef}
        onScroll={noteScroll}
        // A keyboard or switch user can scroll the sheet's list.
        tabIndex={phone ? 0 : undefined}
      >
        {chatMessages &&
          chatMessages.map((msg, index) => (
            <ChatLine
              key={msg.sender + index}
              msg={msg}
              isOwnMessage={msg.sender === loggedInUser}
              picture={profilePictures?.[msg.sender]}
              text={visibleText(String(msg.message ?? ""))}
            />
          ))}
      </div>
      <ChatEntry lobbyId={lobbyId} onSent={followNext} />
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
