import React, { useState, useEffect, useRef } from "react";
import { RootState } from "../../redux/store";
import { useDispatch, useSelector } from "react-redux";
import { Link, useParams } from "react-router-dom";
import defaultAvatar from "../../assets/default-avatar.jpg";
import "../../styles/Profile.css";
import { setError } from "../../redux/errorSlice";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { motion } from "framer-motion";
import { api, ApiError } from "../../utils/api";
import GameBanNotice from "../GameBanNotice";

const LOAD_FAILED = "Could not load this profile";

// A banned profile is answered with 403 and its own wording; everything else is a missing or a failed load.
const noticeFor = (error: unknown) => {
  if (!(error instanceof ApiError)) return LOAD_FAILED;
  if (error.status === 403) return error.message;
  if (error.status === 401 || error.status === 404) return "Profile not found";
  return LOAD_FAILED;
};

interface Friend {
  username: string;
  profilePicture: string;
}

interface UserProfile {
  username: string;
  currency: number;
  profilePicture: string;
  // Only the owner and staff are sent the role and the ban flags.
  role?: string;
  gameBan?: boolean;
  chatBan?: boolean;
  friends: Friend[];
  isFriend: boolean;
  requestSent: boolean;
  requestReceived: boolean;
  classicStats: { [key: string]: number };
  knowledgeStats: { [key: string]: number };
}

interface ProfileProps {
  user1?: string;
}

const Profile: React.FC<ProfileProps> = ({ user1 }) => {
  const { username: paramUsername } = useParams<{ username: string }>();
  const userFromRedux = useSelector((state: RootState) => state.user);
  const usernameFromRedux = userFromRedux.username;
  const currUserRole = userFromRedux.role;
  const username = paramUsername || user1 || usernameFromRedux;
  const [user, setUserProfile] = useState<UserProfile | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const dispatch = useDispatch();

  // Only the newest request may update the page: a slower reply for an earlier profile is dropped.
  const latestRequest = useRef(0);

  // Retrieve profile details
  const fetchProfile = async () => {
    const request = ++latestRequest.current;
    try {
      const profile = await api<UserProfile>(`/api/profile/${username}`);
      if (request !== latestRequest.current) return;
      setUserProfile(profile);
      setNotice(null);
    } catch (error) {
      if (request !== latestRequest.current) return;
      setUserProfile(null);
      setNotice(noticeFor(error));
    }
  };

  useEffect(() => {
    if (!username) return;
    // The previous profile must not stay shown, or acted on, under the new address.
    setUserProfile(null);
    setNotice(null);
    fetchProfile();
    return () => {
      latestRequest.current += 1;
    };
  }, [username]);

  const changeFriend = async (action: "add" | "remove") => {
    try {
      const data = await api<{ message: string }>(
        `/api/friends/${usernameFromRedux}/${action}`,
        {
          method: "PUT",
          body: { friendUsername: user.username },
          fallback: "Unknown error."
        }
      );
      dispatch(setError({ errorMessage: data.message, success: true }));
      fetchProfile();
    } catch (error) {
      dispatch(
        setError({
          errorMessage:
            error instanceof ApiError
              ? `Failed to ${action} friend: ${error.message}`
              : `An error occurred while ${action === "add" ? "adding" : "removing"} the friend.`,
          success: false
        })
      );
    }
  };
  const handleAddFriend = () => changeFriend("add");
  const handleDeleteFriend = () => changeFriend("remove");

  // User reporting handlers
  const [reportSending, setReportSending] = useState<boolean>(false);
  const handleReport = async (usernameToReport: string) => {
    setReportSending(true);
    try {
      await api("/api/profile/report", {
        method: "POST",
        body: {
          reported: usernameToReport,
          source: "profile",
          lobbyId: null,
          reasons: ["Inappropriate Username"]
        }
      });
      dispatch(
        setError({
          errorMessage: "User reported successfully.",
          success: true
        })
      );
    } catch (error) {
      dispatch(
        setError({
          errorMessage:
            error instanceof ApiError
              ? "Failed to report user: " + error.message
              : "Error reporting user:" + String(error),
          success: false
        })
      );
    }
    setReportSending(false);
  };

  if (!user) {
    // A profile that is still loading shows nothing; a missing username has nothing to load.
    if (username && !notice) return null;
    return <div className="not-found">{notice ?? "Profile not found"}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="profile-container">
        <div className="header-buttons">
          <div className="profile-header-container">
            <div className="profile-header">
              <h1 className="profile-name">{user.username}&apos;s Profile</h1>
              <img
                src={user.profilePicture || defaultAvatar}
                alt={`${user.username}'s profile`}
                className="profile-image"
              />
            </div>
          </div>

          <div className="role-container">
            {user.role && (
              <p className="profile-role">
                {user.role === "superadmin"
                  ? "👑 Superadmin"
                  : user.role === "admin"
                    ? "🛡️ Admin"
                    : "👤 User"}
              </p>
            )}

            {user.username !== usernameFromRedux && (
              <>
                {currUserRole === "user" ||
                (currUserRole === "admin" &&
                  (user.role === "superadmin" || user.role === "admin")) ? (
                  userFromRedux.gameBan ? (
                    <GameBanNotice />
                  ) : (
                    <button
                      className={`report-button ${reportSending && "disabled"}`}
                      onClick={() => handleReport(user.username)}
                    >
                      Report Username
                      {reportSending && (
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
                    </button>
                  )
                ) : (
                  <Link to={`/profile/${username}/manage`}>
                    <button className="manage-button">Manage User</button>
                  </Link>
                )}
              </>
            )}
          </div>

          <div className="friend-buttons-container">
            {user.username !== usernameFromRedux && (
              <>
                {user.isFriend && (
                  <button
                    className="remove-friend-button"
                    onClick={handleDeleteFriend}
                  >
                    Remove Friend
                  </button>
                )}

                {!userFromRedux.gameBan &&
                  !user.isFriend &&
                  user.requestReceived && (
                    <button
                      className="add-friend-button"
                      onClick={handleAddFriend}
                    >
                      Confirm Friend Request
                    </button>
                  )}

                {!userFromRedux.gameBan &&
                  !user.requestReceived &&
                  !user.requestSent && (
                    <button
                      className="add-friend-button"
                      onClick={handleAddFriend}
                    >
                      Add Friend
                    </button>
                  )}

                {!user.requestReceived && user.requestSent && (
                  <button
                    className="remove-friend-button"
                    onClick={handleDeleteFriend}
                  >
                    Delete Friend Request
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <Link to={`/profile/${username}/matchhistory`}>
          <button className="see-match-history">Match History</button>
        </Link>

        <div className="profile-details-container">
          <div className="stats-container">
            <div className="profile-details">
              <h3>Classic Stats:</h3>
              <p>
                <strong>Overall Score:</strong> {user.classicStats.score}
              </p>
              <p>
                <strong>Win Rate:</strong> {user.classicStats.winRate}
              </p>
              <p>
                <strong>Matches Won:</strong> {user.classicStats.wonMatches}
              </p>
              <p>
                <strong>Total Matches:</strong> {user.classicStats.totalMatches}
              </p>
              <p>
                <strong>Correct Rate:</strong> {user.classicStats.correctRate}
              </p>
              <p>
                <strong>Correct Answers:</strong>{" "}
                {user.classicStats.correctAnswer}
              </p>
              <p>
                <strong>Total Answered:</strong> {user.classicStats.totalAnswer}
              </p>
            </div>
            <div className="profile-details">
              <h3>Knowledge Stats:</h3>
              <p>
                <strong>Overall Score:</strong> {user.knowledgeStats.score}
              </p>
              <p>
                <strong>Win Rate:</strong> {user.knowledgeStats.winRate}
              </p>
              <p>
                <strong>Matches Won:</strong> {user.knowledgeStats.wonMatches}
              </p>
              <p>
                <strong>Total Matches:</strong>{" "}
                {user.knowledgeStats.totalMatches}
              </p>
              <p>
                <strong>Correct Rate:</strong> {user.knowledgeStats.correctRate}
              </p>
              <p>
                <strong>Correct Answers:</strong>{" "}
                {user.knowledgeStats.correctAnswer}
              </p>
              <p>
                <strong>Total Answered:</strong>{" "}
                {user.knowledgeStats.totalAnswer}
              </p>
            </div>
          </div>

          <div className="friends-list-container">
            <div className="friends-list">
              <h3>
                <Link to={`/profile/${user.username}/friends`}>Friends:</Link>
              </h3>
              <ul>
                {user.friends.map((friend, index) => (
                  <li key={friend.username}>
                    <Link to={`/profile/${friend.username}`}>
                      <span>{index + 1}. </span>
                      {friend.username}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default Profile;
