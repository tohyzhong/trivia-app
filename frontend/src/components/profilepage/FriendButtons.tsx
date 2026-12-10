import React from "react";
import ActionButton from "../ActionButton";
import type { UserProfile } from "./useProfile";

interface FriendButtonsProps {
  user: UserProfile;
  viewerGameBanned: boolean;
  busy: boolean;
  onAdd: () => void;
  onDelete: () => void;
}

const FriendButtons: React.FC<FriendButtonsProps> = ({
  user,
  viewerGameBanned,
  busy,
  onAdd,
  onDelete
}) => {
  const friendButton = (
    className: string,
    label: string,
    onClick: () => void
  ) => (
    <ActionButton className={className} busy={busy} onClick={onClick}>
      {label}
    </ActionButton>
  );

  return (
    <>
      {user.isFriend &&
        friendButton("remove-friend-button", "Remove Friend", onDelete)}

      {!viewerGameBanned &&
        !user.isFriend &&
        user.requestReceived &&
        friendButton("add-friend-button", "Confirm Friend Request", onAdd)}

      {!viewerGameBanned &&
        !user.requestReceived &&
        !user.requestSent &&
        friendButton("add-friend-button", "Add Friend", onAdd)}

      {!user.requestReceived &&
        user.requestSent &&
        friendButton("remove-friend-button", "Delete Friend Request", onDelete)}
    </>
  );
};

export default FriendButtons;
