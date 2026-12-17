import React from "react";
import { pictureProps } from "../../utils/pictureSrc";
import RoleActions from "./RoleActions";
import { statusOf } from "./accountStatus";
import { roleLabel } from "./roleLabel";
import type { ManageUserProfile } from "./useManagedUser";

interface ManagedUserCardProps {
  user: ManageUserProfile;
  viewerRole: string;
  busy: boolean;
  onChangeRole: (newRole: string) => void;
}

const ManagedUserCard: React.FC<ManagedUserCardProps> = ({
  user,
  viewerRole,
  busy,
  onChangeRole
}) => {
  const status = statusOf(user);
  return (
    <div className="user-info-container">
      <div className="user-info">
        <img
          {...pictureProps(user.profilePicture)}
          alt={user.username}
          className="profile-picture"
        />
        <div className="user-info-details">
          <p>
            <strong>Username:</strong> {user.username}
          </p>
          <p>
            <strong>Role:</strong>{" "}
            <span className="profile-role">{roleLabel(user.role)}</span>
          </p>
          <p>
            <strong>Status: </strong>
            <span className={`verification-status ${status.className}`}>
              {status.label}
            </span>
          </p>
        </div>
      </div>
      <div className="role-update-actions">
        <RoleActions
          viewerRole={viewerRole}
          targetRole={user.role}
          busy={busy}
          onChange={onChangeRole}
        />
      </div>
    </div>
  );
};

export default ManagedUserCard;
