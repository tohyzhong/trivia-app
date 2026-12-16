import React, { useEffect, useState } from "react";
import { ColDef, ICellRendererParams } from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import defaultAvatar from "../../assets/default-avatar.jpg";
import "../../styles/friendslist.css";
import { useDispatch, useSelector } from "react-redux";
import { RootState } from "../../redux/store";
import ToggleButton from "./ToggleButton";
import { setError } from "../../redux/errorSlice";
import { motion } from "framer-motion";
import GameBanNotice from "../GameBanNotice";

interface Friend {
  username: string;
  profilePicture: string;
}

const FriendsList: React.FC = () => {
  const [renderIncoming, setRenderIncoming] = useState<boolean>(false);

  // Relevent usernames
  const { username } = useParams<{ username: string }>();
  const loggedInUser = useSelector((state: RootState) => state.user.username);
  const gameBanned = useSelector((state: RootState) => state.user.gameBan);

  // List data
  const [friends, setFriends] = useState<Friend[]>([]);
  const [incomingFriends, setIncomingFriends] = useState<Friend[]>([]);

  // Loading and error utils
  const navigate = useNavigate();
  const dispatch = useDispatch();

  // Fetching friends information
  const fetchFriends = async () => {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/friends/${username}/all`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            mutual: true,
            incoming: loggedInUser === username
          })
        }
      );
      if (!response.ok) throw new Error("Failed to fetch friends");

      const data = await response.json();
      setFriends(data.mutual);
      setIncomingFriends(data.incoming);
    } catch (err) {
      dispatch(
        setError({ errorMessage: "Could not fetch friends", success: false })
      );
      console.error(err);
    }
  };

  useEffect(() => {
    if (!username || !loggedInUser) return; // Not loaded in
    if (renderIncoming && loggedInUser !== username) navigate("/noaccess"); // Deny access to view other people's incoming friend requests
    fetchFriends();
  }, [username, loggedInUser]);

  const handleButtonClick = () => {
    setRenderIncoming(!renderIncoming);
  };

  const addFriend = async (friendUsername: string) => {
    try {
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/friends/${loggedInUser}/add`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json"
          },
          credentials: "include",
          body: JSON.stringify({
            friendUsername
          })
        }
      );

      if (!response.ok)
        throw new Error("Failed to accept incoming friend request");
      else {
        dispatch(
          setError({
            errorMessage: `You are now friends with ${friendUsername}`,
            success: true
          })
        );
      }
    } catch (error) {
      dispatch(
        setError({
          errorMessage:
            "Unable to accept friend requests. Please reload the page.",
          success: false
        })
      );
      console.error(error);
    }
    fetchFriends(); // Reset friends info
  };

  const declineFriend = async (friendUsername: string) => {
    try {
      // Remove incoming friend relation
      const response = await fetch(
        `${import.meta.env.VITE_API_URL}/api/friends/${loggedInUser}/remove`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json"
          },
          credentials: "include",
          body: JSON.stringify({
            friendUsername
          })
        }
      );

      if (!response.ok)
        throw new Error("Failed to decline incoming friend request");
      else {
        dispatch(
          setError({
            errorMessage: renderIncoming
              ? "Friend request ignored."
              : "Friend removed.",
            success: true
          })
        );
      }
    } catch (error) {
      dispatch(
        setError({
          errorMessage:
            "Unable to decline friend requests. Please reload the page.",
          success: false
        })
      );
      console.error(error);
    }
    fetchFriends(); // Reset friends info
  };

  const handleAccept = (friendUsername: string) => {
    addFriend(friendUsername);
  };

  const handleDecline = (friendUsername: string) => {
    declineFriend(friendUsername);
  };

  const columnDefs: ColDef<Friend>[] = [
    {
      headerName: "Avatar",
      field: "profilePicture",
      flex: 1,
      autoHeight: true,
      sortable: false,
      resizable: false,
      cellRenderer: (params: ICellRendererParams<Friend>) => {
        const profilePic = params.value || defaultAvatar;
        return (
          <Link
            className="avatar-cell"
            to={`/profile/${params.data.username}`}
            style={{ width: "40px", height: "40px" }}
          >
            <img
              src={profilePic}
              alt={username}
              onError={(e) => (e.currentTarget.src = defaultAvatar)}
              style={{
                borderRadius: "50%",
                width: "40px",
                height: "40px",
                cursor: "pointer",
                objectFit: "cover"
              }}
            />
          </Link>
        );
      }
    },
    {
      headerName: "Username",
      field: "username",
      sortable: true,
      resizable: false,
      filter: true,
      flex: 3,
      cellRenderer: (params: ICellRendererParams<Friend>) => {
        return (
          <Link
            to={`/profile/${params.data.username}`}
            style={{
              all: "unset"
            }}
          >
            <span className="username-link">{params.value}</span>
          </Link>
        );
      }
    },
    ...(loggedInUser === username
      ? [
          {
            headerName: "Actions",
            flex: renderIncoming ? 3 : 1.5,
            sortable: false,
            resizable: false,
            cellRenderer: (params: ICellRendererParams<Friend>) => {
              return (
                <div className="actions-button-container">
                  {!gameBanned && (
                    <button
                      className="accept-button"
                      onClick={() => handleAccept(params.data.username)}
                      style={renderIncoming ? {} : { display: "none" }}
                    >
                      Accept
                    </button>
                  )}
                  <button
                    className="decline-button"
                    onClick={() => handleDecline(params.data.username)}
                  >
                    {renderIncoming ? "Decline" : "Remove Friend"}
                  </button>
                </div>
              );
            }
          }
        ]
      : [])
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className="friendslist-container">
        <h2> {username}&apos;s Friends</h2>
        {loggedInUser === username && (
          <ToggleButton
            onClick={handleButtonClick}
            incoming={renderIncoming}
            numFriends={incomingFriends.length}
          />
        )}

        {gameBanned && renderIncoming && <GameBanNotice />}

        {(renderIncoming ? incomingFriends : friends).length === 0 ? (
          <p>
            You have{" "}
            {renderIncoming ? "no incoming friend requests" : "no friends yet."}
          </p>
        ) : (
          <div className="ag-theme-alpine">
            <AgGridReact
              pagination={true}
              paginationPageSize={20}
              paginationPageSizeSelector={[20, 50, 100]}
              columnDefs={columnDefs}
              rowData={renderIncoming ? incomingFriends : friends}
              domLayout="autoHeight"
            />
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default FriendsList;
