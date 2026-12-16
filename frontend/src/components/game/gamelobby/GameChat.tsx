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

interface GameChatProps {
  lobbyId: string;
  chatMessages: ChatMessage[];
  playerStates?: { [username: string]: PlayerState };
  gameType?: string;
  profilePictures?: { [username: string]: string };
}

const GameChat: React.FC<GameChatProps> = (props) => {
  const { lobbyId, chatMessages, playerStates, gameType, profilePictures } =
    props;
  const visibleText = useVisibleText();
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const { listRef, noteScroll, followNext } = useChatScroll(chatMessages);
  const [reported, setReported] = useState<string | null>(null);

  return (
    <div className="stats-chat-container">
      {reported !== null && (
        <ReportUser
          username={reported}
          setActive={() => setReported(null)}
          lobbyId={lobbyId}
        />
      )}

      {playerStates && (
        <ScoreSummary
          playerStates={playerStates}
          gameType={gameType}
          profilePictures={profilePictures}
          onReport={setReported}
        />
      )}

      <div
        className="game-lobby-chat-container"
        style={playerStates ? { height: "50%" } : { height: "100%" }}
      >
        <div
          className="game-lobby-chat-messages"
          ref={listRef}
          onScroll={noteScroll}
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
    </div>
  );
};

export default GameChat;
