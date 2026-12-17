import React from "react";
import { useDispatch } from "react-redux";
import { setError } from "../../../redux/errorSlice";
import ActionButton from "../../ActionButton";
import "../../../styles/room-code.css";

interface InviteCardProps {
  lobbyId: string;
  // A lobby stored before room codes has none.
  code?: string;
}

/** The two ways to bring a friend into the lobby: its room code and its invite link. */
const InviteCard: React.FC<InviteCardProps> = ({ lobbyId, code }) => {
  const dispatch = useDispatch();

  const copy = async (text: string, copied: string, failed: string) => {
    try {
      await navigator.clipboard.writeText(text);
      dispatch(setError({ errorMessage: copied, success: true }));
    } catch {
      dispatch(setError({ errorMessage: failed, success: false }));
    }
  };

  return (
    <div className="invite-card">
      {code && (
        <div className="invite-row">
          <p>
            <span>Join code</span>
            <strong aria-label={code.split("").join(" ")}>{code}</strong>
          </p>
          <ActionButton
            variant="primary"
            className="copy-code"
            onClick={() =>
              copy(code, "Room code copied!", "Could not copy the room code.")
            }
          >
            Copy code
          </ActionButton>
        </div>
      )}
      <div className="invite-row">
        <p>
          <span>Invite link</span>
          <span>Send it to friends</span>
        </p>
        <ActionButton
          variant="primary"
          className="invite-link"
          onClick={() =>
            copy(
              `${window.location.origin}/play/join/${lobbyId}`,
              "Invite Link Copied!",
              "Could not copy the invite link."
            )
          }
        >
          Copy link
        </ActionButton>
      </div>
    </div>
  );
};

export default InviteCard;
