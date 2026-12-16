import React from "react";
import { Link } from "react-router-dom";
import ActionButton from "../ActionButton";
import GameBanNotice from "../GameBanNotice";
import { canManage } from "./canManage";

interface ProfileModerationProps {
  viewerRole: string;
  viewerGameBanned: boolean;
  targetRole: string | undefined;
  username: string;
  busy: boolean;
  onReport: () => void;
}

// What a viewer can do about someone else's account: report it, or manage it as staff.
const ProfileModeration: React.FC<ProfileModerationProps> = ({
  viewerRole,
  viewerGameBanned,
  targetRole,
  username,
  busy,
  onReport
}) => {
  if (canManage(viewerRole, targetRole))
    return (
      <Link to={`/profile/${username}/manage`}>
        <button className="manage-button">Manage User</button>
      </Link>
    );
  if (viewerGameBanned) return <GameBanNotice />;
  return (
    <ActionButton className="report-button" busy={busy} onClick={onReport}>
      Report Username
    </ActionButton>
  );
};

export default ProfileModeration;
