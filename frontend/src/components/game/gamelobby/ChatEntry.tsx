import React from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../../redux/store";
import { playClickSound } from "../../../utils/soundManager";
import { setError } from "../../../redux/errorSlice";
import { setChatDraft } from "../../../redux/lobbySlice";
import { api } from "../../../utils/api";

interface ChatEntryProps {
  lobbyId: string;
  /** Runs once the server has taken the reader's message. */
  onSent: () => void;
  /** Whether the line goes to the writer's team only. */
  team?: boolean;
}

const ChatEntry: React.FC<ChatEntryProps> = ({ lobbyId, onSent, team }) => {
  const isChatBanned = useSelector((state: RootState) => state.user.chatBan);
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const dispatch = useDispatch();
  // Each chat of each lobby keeps its own unsent line.
  const channel = `${lobbyId}/${team ? "team" : "all"}`;
  const chatInput = useSelector(
    (state: RootState) => state.lobby.chatDrafts[channel] ?? ""
  );
  const setChatInput = (text: string) =>
    dispatch(setChatDraft({ channel, text }));

  const canSend = chatInput.trim() !== "";
  const handleSend = async () => {
    if (!canSend) return;
    playClickSound();
    try {
      await api(`/api/lobby/chat/${lobbyId}`, {
        method: "POST",
        body: {
          player: loggedInUser,
          message: chatInput,
          ...(team && { team })
        }
      });
      onSent();
      setChatInput("");
    } catch (error) {
      console.error("Error sending chat message:", error);
      dispatch(
        setError({ errorMessage: (error as Error).message, success: false })
      );
    }
  };

  const handleKeyPress = async (
    event: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (event.key === "Enter") {
      await handleSend();
    }
  };

  return (
    <div className="game-lobby-chat-entry">
      {isChatBanned && (
        <div className="disabled-overlay">
          <h3 className="disabled-text">You are currently chat banned.</h3>
        </div>
      )}
      <input
        type="text"
        className="chat-input"
        maxLength={300}
        placeholder={
          team ? "Message your team only..." : "Type your message here..."
        }
        value={chatInput}
        onChange={(event) => setChatInput(event.target.value)}
        onKeyDown={handleKeyPress}
      />
      <button
        className="chat-send-button"
        onClick={handleSend}
        disabled={!canSend}
      >
        Send
      </button>
    </div>
  );
};

export default ChatEntry;
