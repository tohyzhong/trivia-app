import React from "react";
import defaultAvatar from "../../assets/default-avatar.jpg";
import { useCooldown } from "../../hooks/useCooldown";
import { useRequestAction } from "../../hooks/useRequestAction";
import ActionButton from "../ActionButton";
import { statusOf } from "../profilepage/accountStatus";

export interface UserProfile {
  username: string;
  profilePicture: string;
  email: string;
  verified: boolean;
  gameBan: boolean;
}

interface AccountSectionProps {
  user: UserProfile;
  username: string;
}

/** Who the player is: picture, name, email, status, and the way to get a verification email. */
const AccountSection: React.FC<AccountSectionProps> = ({ user, username }) => {
  const { busy, send } = useRequestAction();
  const { remaining, triggerCooldown } = useCooldown(
    `lastVerificationEmail:${username}`,
    60000
  );
  const status = statusOf(user);

  const sendVerification = async () => {
    const sent = await send("/api/auth/send-verification-email", {
      method: "POST",
      body: { username },
      success:
        "Verification email sent! Please check your email to verify your account.",
      fallback: "Error sending verification email"
    });
    if (sent) triggerCooldown();
  };

  return (
    <div className="user-info">
      <img
        src={user.profilePicture || defaultAvatar}
        alt={username}
        className="profile-picture"
      />
      <div className="user-info-details">
        <p>
          <strong>Username:</strong> {username}
        </p>
        <p>
          <strong>Email:</strong> {user.email ?? "Unknown"}
        </p>
        <p>
          <strong>Status: </strong>
          <span className={`verification-status ${status.className}`}>
            {status.label}
          </span>
        </p>
      </div>
      <div className="verification-email">
        {!user.verified && (
          <ActionButton
            onClick={sendVerification}
            busy={busy}
            disabled={remaining > 0}
          >
            {remaining > 0
              ? `Wait ${Math.ceil(remaining / 1000)}s for Resend`
              : "Verify"}
          </ActionButton>
        )}
      </div>
    </div>
  );
};

export default AccountSection;
