import React, { useRef } from "react";
import "../../styles/manageuser.css";
import "../../styles/phone-pages.css";
import { Link, useParams } from "react-router-dom";
import { useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { motion } from "framer-motion";
import BanPanel from "./BanPanel";
import ManagedUserCard from "./ManagedUserCard";
import { useManagedUser } from "./useManagedUser";
import { useStaffActions } from "./useStaffActions";

const ManageUser: React.FC = () => {
  // User to manage
  const { username: paramUsername } = useParams<{ username: string }>();

  // Expected admin user
  const userFromRedux = useSelector((state: RootState) => state.user);
  const currUserRole = userFromRedux.role;

  const { user, turnedAway, fetchUser } = useManagedUser({
    paramUsername,
    username: userFromRedux.username,
    role: currUserRole
  });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { action, mfaCode, setMfaCode, submitBan, changeRole } =
    useStaffActions({ user, fetchUser, headingRef });

  if (turnedAway || !user) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="manage-container phone-page phone-card">
        <div className="profile-header">
          <Link to={`/profile/${paramUsername}`}>
            <button className="back-button">← Back</button>
          </Link>
          <h1 className="profile-name" ref={headingRef} tabIndex={-1}>
            Manage {user.username}&apos;s Profile
          </h1>
        </div>
        <div className="mfa-code-field">
          <label htmlFor="mfa-code">Authenticator code</label>
          <input
            id="mfa-code"
            type="text"
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value)}
            autoComplete="one-time-code"
            placeholder="Code or recovery code (each code works once), needed for role changes and bans"
          />
        </div>
        <ManagedUserCard
          user={user}
          viewerRole={currUserRole}
          busy={action.busy}
          onChangeRole={changeRole}
        />
        <BanPanel
          user={user}
          viewerRole={currUserRole}
          action={action}
          submitBan={submitBan}
        />
      </div>
    </motion.div>
  );
};

export default ManageUser;
