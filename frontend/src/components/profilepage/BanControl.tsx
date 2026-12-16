import React, { useState } from "react";
import { useBusy } from "../../hooks/useBusy";
import ActionButton from "../ActionButton";
import type { ManageUserProfile } from "./useManagedUser";

interface BanControlProps {
  kind: "chat" | "game";
  user: ManageUserProfile;
  /** The page's one action at a time: a ban and a role change share the one-time code. */
  action: ReturnType<typeof useBusy>;
  /** Sends the ban; resolves true when the ban changed, so its reason is spent. */
  onSubmit: (reason: string) => Promise<boolean>;
}

// One reason field and one button for a chat or a game ban.
const BanControl: React.FC<BanControlProps> = ({
  kind,
  user,
  action,
  onSubmit
}) => {
  const [reason, setReason] = useState("");
  const banned = kind === "chat" ? user.chatBan : user.gameBan;
  const inputId = `${kind}-ban-reason`;

  return (
    <form
      className={`${kind}-ban-change`}
      onSubmit={(e) => {
        e.preventDefault();
        action.run(async () => {
          if (await onSubmit(reason)) setReason("");
        });
      }}
    >
      <label htmlFor={inputId}>
        {kind === "chat" ? "Chat" : "Game"} ban reason
      </label>
      <input
        id={inputId}
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder={`Enter a reason for ${kind} ${banned ? "un" : ""}banning ${user.username}`}
      />
      <ActionButton
        type="submit"
        className={banned ? "unban-button" : "ban-button"}
        style={{ height: "auto" }}
        busy={action.busy}
      >
        {kind === "chat" ? "Chat" : "Game"} {banned ? "Unb" : "B"}an{" "}
        {user.username}
      </ActionButton>
    </form>
  );
};

export default BanControl;
