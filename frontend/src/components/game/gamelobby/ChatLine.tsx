import React from "react";
import defaultAvatar from "../../../assets/default-avatar.jpg";
import type { ChatMessage } from "../../../types/lobby";

interface ChatLineProps {
  msg: ChatMessage;
  isOwnMessage: boolean;
  picture: string | undefined;
  text: string;
}

const ChatLine: React.FC<ChatLineProps> = ({
  msg,
  isOwnMessage,
  picture,
  text
}) => {
  // Only the flag marks a game line: a player may be called "System" or type its text.
  const isSystemMessage = msg.system === true;
  const owner = isOwnMessage ? "own" : "other";

  return (
    <div className={`chat-message ${isSystemMessage ? "system" : owner}`}>
      {!isOwnMessage && !isSystemMessage && (
        <img
          src={picture || defaultAvatar}
          alt={msg.sender}
          className="chat-avatar"
        />
      )}
      <div className="chat-bubble">
        {!isSystemMessage && (
          <span className="chat-sender-name">{String(msg.sender ?? "")}</span>
        )}
        <span className="chat-text">{text}</span>
      </div>
    </div>
  );
};

export default ChatLine;
