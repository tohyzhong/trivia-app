import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import "../../styles/Settings.css";
import "../../styles/phone-pages.css";
import { motion } from "framer-motion";
import { setError } from "../../redux/errorSlice";
import AccountSection from "./AccountSection";
import CosmeticEffectsSection from "./CosmeticEffectsSection";
import DangerSection from "./DangerSection";
import EmailSection from "./EmailSection";
import PasswordSection from "./PasswordSection";
import ProfilePictureChange from "./ProfilePictureChange";
import { useOwnProfile } from "./useOwnProfile";

const Settings: React.FC = () => {
  const stateUser = useSelector((state: RootState) => state.user);
  const username = stateUser.username || "";
  const dispatch = useDispatch();

  const { user, setUser: setUserLocal, loadFailed } = useOwnProfile(username);
  const count = useRef(0);

  // One password field serves the email, password and deletion requests.
  const [currentPassword, setCurrentPassword] = useState<string>("");
  const clearPassword = () => setCurrentPassword("");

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
  }, [user, dispatch]);

  if (loadFailed) return <p role="alert">Could not load your settings.</p>;
  if (!user) return <p role="status">Loading settings...</p>;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="settings-container phone-page phone-card">
        <h1>Profile Settings</h1>
        <AccountSection user={user} username={username} />

        <ProfilePictureChange
          username={username}
          picture={user.profilePicture}
          onChanged={(profilePicture) =>
            setUserLocal({ ...user, profilePicture })
          }
        />

        <CosmeticEffectsSection />

        <div className="settings-actions">
          {/* A form of its own, so browsers and password managers see the field; Enter sends nothing. */}
          <form className="email-change" onSubmit={(e) => e.preventDefault()}>
            <label htmlFor="current-password">Current Password:</label>
            <input
              id="current-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Needed to change your email or password, or to delete your account"
            />
          </form>

          <EmailSection
            username={username}
            currentPassword={currentPassword}
            onSent={clearPassword}
          />
          <PasswordSection
            username={username}
            currentPassword={currentPassword}
            onSent={clearPassword}
          />
          <DangerSection
            username={username}
            currentPassword={currentPassword}
            onSent={clearPassword}
          />
        </div>
      </div>
    </motion.div>
  );
};

export default Settings;
