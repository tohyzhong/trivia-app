import React from "react";
import { RootState } from "../../redux/store";
import { useSelector } from "react-redux";
import { roleLabel } from "./roleLabel";
import { sameUser } from "./sameUser";
import { Link, useParams } from "react-router-dom";
import "../../styles/Profile.css";
import "../../styles/phone-pages.css";
import { motion } from "framer-motion";
import FriendButtons from "./FriendButtons";
import ProfileModeration from "./ProfileModeration";
import ProfileCollection from "./ProfileCollection";
import ProfileProgress from "./ProfileProgress";
import ProfileSummary from "./ProfileSummary";
import { useProfile } from "./useProfile";
import { useProfileActions } from "./useProfileActions";

const Profile: React.FC = () => {
  const { username: paramUsername } = useParams<{ username: string }>();
  const userFromRedux = useSelector((state: RootState) => state.user);
  const usernameFromRedux = userFromRedux.username;
  const username = paramUsername || usernameFromRedux;
  const { user, notice, fetchProfile } = useProfile(username);
  const actions = useProfileActions({
    username: usernameFromRedux,
    user,
    refresh: fetchProfile
  });

  if (!user) {
    // A profile that is still loading shows nothing; a missing username has nothing to load.
    if (username && !notice) return null;
    return <div className="not-found">{notice ?? "Profile not found"}</div>;
  }

  const isOther = !sameUser(user.username, usernameFromRedux);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="profile-container phone-page phone-card">
        <ProfileProgress user={user} own={!isOther} refresh={fetchProfile} />
        {!isOther && (
          <ProfileCollection
            // A prestige gives a frame: the collection is fetched anew.
            key={user.prestige}
            username={user.username}
            level={user.level}
            onWorn={fetchProfile}
          />
        )}

        <div className="header-buttons">
          <div className="role-container">
            {user.role && (
              <p className="profile-role">{roleLabel(user.role)}</p>
            )}

            {isOther && (
              <ProfileModeration
                viewerRole={userFromRedux.role}
                viewerGameBanned={userFromRedux.gameBan}
                targetRole={user.role}
                username={username}
                busy={actions.reportBusy}
                onReport={() => actions.report(user.username)}
              />
            )}
          </div>

          <div className="friend-buttons-container">
            {isOther && (
              <FriendButtons
                user={user}
                viewerGameBanned={userFromRedux.gameBan}
                busy={actions.friendBusy}
                onAdd={actions.addFriend}
                onDelete={actions.deleteFriend}
              />
            )}
          </div>
        </div>

        <Link to={`/profile/${username}/matchhistory`}>
          <button className="see-match-history">Match History</button>
        </Link>

        <ProfileSummary user={user} />
      </div>
    </motion.div>
  );
};

export default Profile;
