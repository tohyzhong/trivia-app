import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import defaultAvatar from "../../assets/default-avatar.jpg";
import "../../styles/Settings.css";
import { useCooldown } from "../../hooks/useCooldown";
import { motion } from "motion/react";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { setError } from "../../redux/errorSlice";
import ProfilePictureChange from "./ProfilePictureChange";
import Spinner from "../Spinner";
import { messageOf } from "../../utils/messageOf";

interface UserProfile {
  username: string;
  profilePicture: string;
  message?: string;
  email: string;
  verified: boolean;
  chatBan: boolean;
  gameBan: boolean;
}

const Settings: React.FC = () => {
  const stateUser = useSelector((state: RootState) => state.user);
  const username = stateUser.username || "";
  const dispatch = useDispatch();

  const [user, setUserLocal] = useState<UserProfile | null>(null);
  const count = useRef(0);

  const [sendingVerification, setSendingVerification] =
    useState<boolean>(false);
  const [sendingPassword, setSendingPassword] = useState<boolean>(false);
  const [sendingEmail, setSendingEmail] = useState<boolean>(false);
  const [sendingDelete, setSendingDelete] = useState<boolean>(false);
  const {
    remaining: verificationCooldown,
    triggerCooldown: triggerVerificationCooldown
  } = useCooldown("lastVerificationEmail", 60000);
  const {
    remaining: passwordResetCooldown,
    triggerCooldown: triggerPasswordResetCooldown
  } = useCooldown("lastPasswordReset", 60000);
  const {
    remaining: emailChangeCooldown,
    triggerCooldown: triggerEmailChangeCooldown
  } = useCooldown("lastEmailChange", 60000);
  const { remaining: deleteCooldown, triggerCooldown: triggerDeleteCooldown } =
    useCooldown("lastAccountDeletion", 60000);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const response = await fetch(
          `${import.meta.env.VITE_API_URL}/api/profile/${username}`,
          {
            credentials: "include"
          }
        );
        const data: UserProfile = await response.json();
        setUserLocal(data);
      } catch (error) {
        console.error("Error fetching profile data", error);
        dispatch(
          setError({
            errorMessage: "Error fetching profile data" + String(error),
            success: false
          })
        );
      }
    };

    if (username) {
      fetchProfile();
    }
  }, [username]);

  const [newEmail, setNewEmail] = useState<string>("");
  const [currentPassword, setCurrentPassword] = useState<string>("");

  // Sends one of the account requests that need the current password. A refusal the player can act
  // on (a wrong password, too many tries) shows the server's words; anything else shows `fallback`.
  const postAccountRequest = async (
    path: string,
    extra: Record<string, string>,
    fallback: string
  ) => {
    const response = await fetch(
      `${import.meta.env.VITE_API_URL}/api/settings/${path}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({ username, currentPassword, ...extra })
      }
    );

    if (!response.ok) {
      const refusal = [400, 429].includes(response.status)
        ? messageOf(await response.json().catch(() => ({})), fallback)
        : fallback;
      throw new Error(refusal);
    }
    setCurrentPassword("");
  };

  // Handle password reset request
  const handlePasswordResetRequest = async () => {
    setSendingPassword(true);
    try {
      await postAccountRequest(
        "change-password",
        {},
        "Error sending password reset request"
      );

      triggerPasswordResetCooldown();
      dispatch(
        setError({
          errorMessage:
            "Password reset request sent! Please check your email for further instructions.",
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: err.message || "Error sending password reset request",
          success: false
        })
      );
    }

    setSendingPassword(false);
  };

  // Handle email change request
  const handleEmailChangeRequest = async () => {
    try {
      setSendingEmail(true);
      await postAccountRequest(
        "change-email",
        { newEmail },
        "Error changing email"
      );

      triggerEmailChangeCooldown();
      dispatch(
        setError({
          errorMessage:
            "Email change request sent! Please check your new email to verify the change.",
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: err.message || "Error changing email",
          success: false
        })
      );
    }

    setSendingEmail(false);
  };

  // Handle account deletion
  const handleAccountDeletion = async () => {
    try {
      setSendingDelete(true);
      await postAccountRequest("delete-account", {}, "Error deleting account");

      triggerDeleteCooldown();
      dispatch(
        setError({
          errorMessage: "Please check your email to confirm account deletion.",
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: err.message || "Error deleting account",
          success: false
        })
      );
    }

    setSendingDelete(false);
  };

  // Handle send verification email
  const handleVerificationEmail = async () => {
    try {
      setSendingVerification(true);
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/auth/send-verification-email`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          credentials: "include",
          body: JSON.stringify({ username })
        }
      );

      if (!response.ok) {
        throw new Error("Error sending verification email");
      }

      triggerVerificationCooldown();
      dispatch(
        setError({
          errorMessage:
            "Verification email sent! Please check your email to verify your account.",
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: err.message || "Error sending verification email",
          success: false
        })
      );
    }

    setSendingVerification(false);
  };

  useEffect(() => {
    if (user?.verified === false && count.current === 0) {
      count.current += 1;
      dispatch(
        setError({
          errorMessage:
            "Your account is not verified. Please check your email to verify your account.",
          success: false
        })
      );
    }
  }, [user]);

  return !user ? (
    <></>
  ) : (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="settings-container">
        <h1>Profile Settings</h1>
        <div className="user-info">
          <img
            src={user?.profilePicture || defaultAvatar}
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
              <span
                className={`verification-status ${
                  user.gameBan
                    ? "banned"
                    : user.verified
                      ? "verified"
                      : "not-verified"
                }`}
              >
                {user.gameBan
                  ? "Banned"
                  : user.verified
                    ? "Verified"
                    : "Not Verified"}
              </span>
            </p>
          </div>
          <div className="verification-email">
            {!user.verified && (
              <button
                onClick={handleVerificationEmail}
                disabled={verificationCooldown > 0 || sendingVerification}
                style={{ alignItems: "center", height: "auto" }}
              >
                {verificationCooldown > 0 ? (
                  `Wait ${Math.ceil(verificationCooldown / 1000)}s for Resend`
                ) : (
                  <>
                    Verify
                    {sendingVerification && (
                      <>
                        &nbsp;
                        <motion.div
                          className="loading-icon-container"
                          animate={{ rotate: 360 }}
                          transition={{
                            repeat: Infinity,
                            duration: 2,
                            ease: "linear"
                          }}
                          style={{
                            alignItems: "center",
                            display: "flex",
                            justifyContent: "center"
                          }}
                        >
                          <AiOutlineLoading3Quarters
                            className="loading-icon"
                            style={{
                              fontSize: "1.2rem",
                              marginLeft: "5px",
                              marginRight: "5px"
                            }}
                          />
                        </motion.div>
                      </>
                    )}
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <div className="settings-actions">
          <ProfilePictureChange
            username={username}
            onChanged={(profilePicture) =>
              setUserLocal({ ...user, profilePicture })
            }
          />

          <div className="email-change">
            <label htmlFor="current-password">Current Password:</label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Needed to change your email or password, or to delete your account"
            />
          </div>

          <div className="email-change">
            <label>New Email:</label>
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="Enter new email"
            />
            <button
              onClick={handleEmailChangeRequest}
              disabled={
                sendingEmail || emailChangeCooldown > 0 || !currentPassword
              }
            >
              {emailChangeCooldown > 0 ? (
                `Wait ${Math.ceil(emailChangeCooldown / 1000)}s to Change Email Again`
              ) : (
                <>
                  Request Email Change
                  {sendingEmail && <Spinner />}
                </>
              )}
            </button>
          </div>

          <div className="password-reset">
            <button
              onClick={handlePasswordResetRequest}
              disabled={
                sendingPassword || passwordResetCooldown > 0 || !currentPassword
              }
            >
              {passwordResetCooldown > 0 ? (
                `Wait ${Math.ceil(passwordResetCooldown / 1000)}s to Change Password Again`
              ) : (
                <>
                  Request Password Reset
                  {sendingPassword && <Spinner />}
                </>
              )}
            </button>
          </div>

          <div className="delete-account">
            <button
              onClick={handleAccountDeletion}
              disabled={sendingDelete || deleteCooldown > 0 || !currentPassword}
            >
              {deleteCooldown > 0 ? (
                `Wait ${Math.ceil(deleteCooldown / 1000)}s to Request Deletions Again`
              ) : (
                <>
                  Delete Account
                  {sendingDelete && <Spinner />}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default Settings;
