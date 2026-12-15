import React, { useEffect, useRef, useState } from "react";
import "../../styles/manageuser.css";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import { setError } from "../../redux/errorSlice";
import defaultAvatar from "../../assets/default-avatar.jpg";
import { motion } from "framer-motion";
import { AiOutlineLoading3Quarters } from "react-icons/ai";
import { api } from "../../utils/api";

interface ManageUserProfile {
  username: string;
  role: string;
  profilePicture: string;
  verified: boolean;
  chatBan: boolean;
  gameBan: boolean;
}

const ManageUser: React.FC = () => {
  // User to manage
  const { username: paramUsername } = useParams<{ username: string }>();
  const [user, setUser] = useState<ManageUserProfile>(null);

  // Expected admin user
  const userFromRedux = useSelector((state: RootState) => state.user);
  const usernameFromRedux = userFromRedux.username;
  const currUserRole = userFromRedux.role;

  const dispatch = useDispatch();
  const navigate = useNavigate();
  if (currUserRole === "user") {
    dispatch(
      setError({ errorMessage: "Unauthorised attempt.", success: false })
    );
    navigate(`/profile/${paramUsername}`);
  } else if (usernameFromRedux === paramUsername) {
    dispatch(
      setError({
        errorMessage: "You cannot manage your own account's status",
        success: false
      })
    );
    navigate(`/profile/${paramUsername}`);
  }

  // Fetch user info. Only the latest request may set the page; a failure after the first load
  // is shown but keeps the admin on the page. Returns what the server holds, or null.
  const latestFetch = useRef(0);
  const fetchUser = async (firstLoad = false) => {
    const turn = ++latestFetch.current;
    try {
      const fresh = await api<ManageUserProfile>(
        `/api/profile/manage/${paramUsername}`
      );
      if (turn !== latestFetch.current) return null;
      setUser(fresh);
      return fresh;
    } catch (error) {
      if (turn !== latestFetch.current) return null;
      dispatch(
        setError({
          errorMessage: `Error fetching user data: ${(error as Error).message}`,
          success: false
        })
      );
      if (firstLoad) navigate("/profile");
      return null;
    }
  };

  useEffect(() => {
    if (paramUsername) {
      fetchUser(true);
    }
  }, [paramUsername]);

  // Admin actions
  const [chatBanReason, setChatBanReason] = useState<string>("");
  const [gameBanReason, setGameBanReason] = useState<string>("");

  const [chatBanSending, setChatBanSending] = useState<boolean>(false);
  const [gameBanSending, setGameBanSending] = useState<boolean>(false);
  const [roleSending, setRoleSending] = useState<boolean>(false);

  // The server decides what the page shows: refetch after every attempt, whatever its outcome,
  // because a ban can be saved even when the email about it fails.
  const submitBan = async (
    path: "chatban" | "ban",
    flag: "chatBan" | "gameBan",
    reason: string,
    after: { clear: () => void; done: () => void; label: string }
  ) => {
    const banned = user[flag];
    try {
      await api(`/api/profile/${path}`, {
        method: "POST",
        body: { bannedUser: user.username, reason, unban: banned }
      });
      dispatch(
        setError({
          errorMessage: `User successfully ${banned ? "un" : ""}banned`,
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({
          errorMessage: `${after.label}: ${(err as Error).message}`,
          success: false
        })
      );
    } finally {
      const fresh = await fetchUser();
      // The ban flipped (even if the request reported a failure): its reason is spent.
      if (fresh && fresh[flag] !== banned) after.clear();
      after.done();
    }
  };

  const handleChatBan = () => {
    setChatBanSending(true);
    return submitBan("chatban", "chatBan", chatBanReason, {
      clear: () => setChatBanReason(""),
      done: () => setChatBanSending(false),
      label: "Error chat banning user"
    });
  };

  const handleGameBan = () => {
    setGameBanSending(true);
    return submitBan("ban", "gameBan", gameBanReason, {
      clear: () => setGameBanReason(""),
      done: () => setGameBanSending(false),
      label: "Error banning user"
    });
  };

  const handleRoleChange = async (newRole: string) => {
    setRoleSending(true);
    try {
      const data = await api<{ message?: string } | null>(
        `/api/profile/updaterole/${user.username}`,
        { method: "PUT", body: { role: newRole } }
      );
      dispatch(
        setError({
          errorMessage: data?.message || `User role updated to ${newRole}`,
          success: true
        })
      );
    } catch (err) {
      dispatch(
        setError({ errorMessage: (err as Error).message, success: false })
      );
    } finally {
      await fetchUser();
      setRoleSending(false);
    }
  };

  // Loading state
  useEffect(() => {
    if (user) setLoading(false);
  }, [user]);

  const [loading, setLoading] = useState<boolean>(true);

  return loading ? (
    <></>
  ) : (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="manage-container">
        <div className="profile-header">
          <Link to={`/profile/${paramUsername}`}>
            <button className="back-button">← Back</button>
          </Link>
          <h1 className="profile-name">
            Manage {user.username}&apos;s Profile
          </h1>
        </div>
        <div className="user-info-container">
          <div className="user-info">
            <img
              src={user?.profilePicture || defaultAvatar}
              alt={user.username}
              className="profile-picture"
            />
            <div className="user-info-details">
              <p>
                <strong>Username:</strong> {user.username}
              </p>
              <p>
                <strong>Role:</strong>{" "}
                <span className="profile-role">
                  {user.role === "superadmin"
                    ? "👑 Superadmin"
                    : user.role === "admin"
                      ? "🛡️ Admin"
                      : "👤 User"}
                </span>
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
          </div>
          <div className="role-update-actions">
            {(() => {
              const roleActions: {
                label: string;
                newRole: string;
                type: "promote" | "demote";
              }[] = [];

              if (currUserRole === "superadmin") {
                if (user.role === "superadmin") {
                  roleActions.push({
                    label: "Demote to Admin",
                    newRole: "admin",
                    type: "demote"
                  });
                } else if (user.role === "admin") {
                  roleActions.push(
                    {
                      label: "Demote to User",
                      newRole: "user",
                      type: "demote"
                    },
                    {
                      label: "Promote to Superadmin",
                      newRole: "superadmin",
                      type: "promote"
                    }
                  );
                } else if (user.role === "user") {
                  roleActions.push({
                    label: "Promote to Admin",
                    newRole: "admin",
                    type: "promote"
                  });
                }
              } else if (currUserRole === "admin") {
                if (user.role === "user") {
                  roleActions.push({
                    label: "Promote to Admin",
                    newRole: "admin",
                    type: "promote"
                  });
                }
              }

              return roleActions.map(({ label, newRole, type }) => (
                <button
                  key={label}
                  className={type === "promote" ? "unban-button" : "ban-button"}
                  onClick={() => handleRoleChange(newRole)}
                  disabled={roleSending}
                >
                  {label}
                </button>
              ));
            })()}
          </div>
        </div>

        <div className="admin-actions">
          <h2>Manage User Status</h2>
          <div className="ban-info-details">
            <p>
              <strong>Chat Access Status:</strong>{" "}
              <span className={user.chatBan ? "banned" : "not-banned"}>
                {user.chatBan ? "Banned" : "Allowed"}
              </span>
            </p>
            <p>
              <strong>Game Access Status: </strong>{" "}
              <span className={user.gameBan ? "banned" : "not-banned"}>
                {user.gameBan ? "Banned" : "Allowed"}
              </span>
            </p>
          </div>

          {(currUserRole === "superadmin" || // Superadmin can ban anyone
            (currUserRole === "admin" && user.role === "user")) && ( // Admin can ban only users
            <>
              <div className="chat-ban-change">
                <label>Reason:</label>
                <input
                  type="text"
                  value={chatBanReason}
                  onChange={(e) => setChatBanReason(e.target.value)}
                  placeholder={`Enter a reason for chat ${user.chatBan ? "un" : ""}banning ${user.username}`}
                />
                <button
                  className={`${user.chatBan ? "unban-button" : "ban-button"} ${chatBanSending && "disabled"}`}
                  onClick={handleChatBan}
                  style={{ height: "auto" }}
                >
                  Chat {user.chatBan ? "Unb" : "B"}an {user.username}
                  {chatBanSending && (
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
              </div>

              <div className="game-ban-change">
                <label>Reason:</label>
                <input
                  type="text"
                  value={gameBanReason}
                  onChange={(e) => setGameBanReason(e.target.value)}
                  placeholder={`Enter a reason for game ${user.gameBan ? "un" : ""}banning ${user.username}`}
                />
                <button
                  className={`${user.gameBan ? "unban-button" : "ban-button"} ${gameBanSending && "disabled"}`}
                  onClick={handleGameBan}
                  style={{ height: "auto" }}
                >
                  Game {user.gameBan ? "Unb" : "B"}an {user.username}
                  {gameBanSending && (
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
              </div>
            </>
          )}
        </div>
      </div>
    </motion.div>
  );
};

export default ManageUser;
